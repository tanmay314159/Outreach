from urllib.parse import urlparse, urljoin

from fastapi import FastAPI, HTTPException, Depends, Request, status
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager
from typing import List, Dict, Optional
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from passlib.context import CryptContext
from jose import JWTError, jwt, ExpiredSignatureError
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
import json
import os
import io
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from schemas import (
    QueryRequest,
    ContactInfo,
    ContactExtractionResponse,
    PerSourceResult,
    UserCreate,
    Token,
    TokenData,
    FeedbackRequest,
    ChatHistoryItem,
    EmailGenerateRequest,
    EmailResponse,
    SearchStats,
    SearchStep,
)
from services import (
    crawler,
    tavily,
    understand_user_query,
    find_candidates,
    select_companies,
)
from contacts import read_websites, extract_companies
from ranking import score_company
from llm import ask_llm_json, LLMUnavailableError, start_usage_tracking
from lead_scorer import LeadRequest, predict_fit_score
from db import User, Query, Response, get_db

# Auth setup
SECRET_KEY = os.getenv("SECRET_KEY", "your-secret-key-change-in-production")  # Load from env or use default
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="signin")

# Local JSONL file where search results and user feedback are collected as ML training data.
TRAINING_DATA_PATH = Path(
    os.getenv("TRAINING_DATA_PATH", Path(__file__).parent / "training_data" / "collected_leads.jsonl")
)
_training_data_lock = threading.Lock()

def _append_jsonl_records(records):
    """
    Append a list of JSON-serializable dicts to the local training-data JSONL file.
    """
    if not records:
        return
    new_lines = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in records)
    with _training_data_lock:
        TRAINING_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(TRAINING_DATA_PATH, "a", encoding="utf-8") as f:
            f.write(new_lines)

def _build_ml_jsonl_records(user_query: str, contacts_found: Dict[str, PerSourceResult]) -> List[dict]:
    """
    Build per-source records with fields expected by ml.ipynb:
    - original_user_query: str
    - org_summary: str
    - contact_info: { email, phone, contact_title }
    - user_feedback: str (empty if unavailable)
    """
    records = []
    for base_url, result in contacts_found.items():
        if not result.summary and not result.contacts:
            continue
        if result.contacts:
            first = result.contacts[0]
            contact_info = {
                "email": first.email,
                "phone": first.phone,
                "contact_title": first.designation,
            }
        else:
            contact_info = {"email": None, "phone": None, "contact_title": None}
        record = {
            "original_user_query": user_query,
            "org_summary": result.summary or "",
            "contact_info": contact_info,
            "user_feedback": "",  # appended later via feedback endpoint if provided
        }
        records.append(record)
    return records

def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password):
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def authenticate_user(db: Session, email: str, password: str):
    user = db.query(User).filter(User.email == email).first()
    if not user:
        return False
    if not verify_password(password, user.password_hash):
        return False
    return user

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=401,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer", "X-Redirect-To": "/auth/login"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise credentials_exception
        token_data = TokenData(email=email)
    except ExpiredSignatureError:
        raise HTTPException(
            status_code=401,
            detail="Token has expired",
            headers={"WWW-Authenticate": "Bearer", "X-Redirect-To": "/auth/login"},
        )
    except JWTError:
        raise credentials_exception
    user = db.query(User).filter(User.email == token_data.email).first()
    if user is None:
        raise credentials_exception
    return user

def get_current_user_optional(token: Optional[str] = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    """Optional authentication - returns None if not authenticated"""
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return None
        user = db.query(User).filter(User.email == email).first()
        return user
    except (JWTError, ExpiredSignatureError):
        return None

async def generate_email_content(
    query: str,
    summary: str,
    details: Optional[Dict[str, str]] = None,
    company_url: Optional[str] = None,
    contact_name: Optional[str] = None,
    contact_designation: Optional[str] = None,
) -> dict:
    details = details or {}
    sender_lines = []
    if details.get("sender_name"):
        sender_lines.append(f"- Sender's name: {details['sender_name']}")
    if details.get("sender_company"):
        sender_lines.append(f"- Sender's company: {details['sender_company']}")
    if details.get("sender_offer"):
        sender_lines.append(f"- What the sender offers or needs: {details['sender_offer']}")
    if details.get("outreach_goal"):
        sender_lines.append(f"- Goal of the email: {details['outreach_goal']}")
    recipient = ", ".join(filter(None, [contact_name, contact_designation])) or "not known"
    prompt = f"""Write a concise, professional business outreach email.

What the sender searched for: "{query}"
About the sender:
{chr(10).join(sender_lines) if sender_lines else "- Not given"}

Recipient company: {company_url or "unknown"}
What we know about the recipient company: {summary}
Recipient person: {recipient}

Rules:
- Address the recipient person by name if known, otherwise use a polite general greeting.
- Make it specific to the recipient company and to the sender's goal; no generic filler.
- Use the sender's real name and company if given; if not, use the placeholders [Your Name] and [Your Company].
- Keep the body under 180 words, with a clear call to action.

Respond ONLY with JSON in this format: {{"subject": "subject text", "body": "body text"}}"""
    return await ask_llm_json(prompt)

# --- FastAPI App Setup ---
@asynccontextmanager
async def lifespan(app: FastAPI):
    await crawler.start()
    try:
        yield
    finally:
        await crawler.close()

app = FastAPI(
    title="Contact Extractor & Website Summary API",
    description="An API to find and extract contact information from important internal pages and generate comprehensive website summaries using AI.",
    version="2.1.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins
    allow_credentials=True,
    allow_methods=["*"],  # Allows all methods
    allow_headers=["*"],  # Allows all headers
    expose_headers=["X-Redirect-To"],  # Expose redirect header to frontend
)

# Global exception handler for authentication errors
@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    if exc.status_code == 401:
        return JSONResponse(
            status_code=401,
            content={
                "detail": exc.detail,
                "redirect_to": "/auth/login"
            },
            headers=exc.headers or {}
        )
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=exc.headers or {}
    )

@app.get("/health")
async def health_check():
    """
    Public health check endpoint - no authentication required.
    """
    return {
        "status": "healthy",
        "service": "Contact Extractor API",
        "version": "2.1.0"
    }

@app.get("/")
async def root(request: Request, db: Session = Depends(get_db)):
    """
    Root endpoint - checks if user is authenticated.
    Returns user info if authenticated, otherwise indicates redirect needed.
    """
    # Try to get token from Authorization header
    auth_header = request.headers.get("Authorization")
    
    if not auth_header or not auth_header.startswith("Bearer "):
        return JSONResponse(
            status_code=401,
            content={
                "authenticated": False,
                "message": "Authentication required",
                "redirect_to": "/auth/login"
            }
        )
    
    token = auth_header.replace("Bearer ", "")
    
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return JSONResponse(
                status_code=401,
                content={
                    "authenticated": False,
                    "message": "Invalid token",
                    "redirect_to": "/auth/login"
                }
            )
        
        user = db.query(User).filter(User.email == email).first()
        if user is None:
            return JSONResponse(
                status_code=401,
                content={
                    "authenticated": False,
                    "message": "User not found",
                    "redirect_to": "/auth/login"
                }
            )
        
        return {
            "authenticated": True,
            "message": "Welcome to Contact Extractor API",
            "user": {
                "email": user.email,
                "id": user.id,
                "created_at": user.created_at.isoformat() if user.created_at else None
            }
        }
        
    except ExpiredSignatureError:
        return JSONResponse(
            status_code=401,
            content={
                "authenticated": False,
                "message": "Token has expired",
                "redirect_to": "/auth/login"
            }
        )
    except JWTError:
        return JSONResponse(
            status_code=401,
            content={
                "authenticated": False,
                "message": "Invalid token",
                "redirect_to": "/auth/login"
            }
        )

@app.post("/signup", response_model=Token)
async def signup(user: UserCreate, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.email == user.email).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed_password = get_password_hash(user.password)
    db_user = User(email=user.email, password_hash=hashed_password)
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.post("/signin", response_model=Token)
async def signin(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

class _StepTimer:
    """Records how long each step of a search takes."""

    def __init__(self):
        self.started = time.perf_counter()
        self.steps: List[SearchStep] = []

    @contextmanager
    def step(self, name: str):
        t0 = time.perf_counter()
        try:
            yield
        finally:
            self.steps.append(SearchStep(name=name, seconds=round(time.perf_counter() - t0, 2)))

    @property
    def total(self) -> float:
        return round(time.perf_counter() - self.started, 2)


def _saved_query_response(query: Query, db: Session, cached: bool = False) -> ContactExtractionResponse:
    responses = db.query(Response).filter(Response.query_id == query.id).all()
    contacts_found = {
        r.base_url: PerSourceResult(
            socials=r.socials or [],
            summary=r.summary or "",
            contacts=r.contacts or [],
            fit_score=r.fit_score or 0.0,
            response_id=r.id,
            **{k: v for k, v in (r.meta or {}).items() if k in PerSourceResult.model_fields},
        )
        for r in responses
    }
    return ContactExtractionResponse(
        contacts_found=contacts_found,
        errors={},
        query_id=query.id,
        query=query.query_text,
        details=query.details or {},
        understanding=query.understanding or {},
        stats=SearchStats(**query.stats) if query.stats else None,
        cached=cached,
    )


def _apply_maps_listing(company: dict, maps: dict) -> None:
    """Fill a company's details from its Google Maps listing: Google's address and phone are the most reliable."""
    if maps.get("title") and not company.get("company_name"):
        company["company_name"] = maps["title"]
    address = maps.get("address") or ""
    searched = maps.get("searched_location") or ""
    place = searched.split(",")[0].strip().lower()
    if place and place not in address.lower():
        # Maps' short addresses often leave out the city. The search was limited to that location,
        # so add it, unless the company's own website gives a full address that names the place.
        if company.get("address") and place in company["address"].lower():
            address = ""
        else:
            address = f"{address}, {searched}" if address else searched
    if address:
        company["address"] = address
    if maps.get("category") and not company.get("company_type"):
        company["company_type"] = maps["category"]
    phone = maps.get("phone")
    if phone:
        digits = "".join(ch for ch in phone if ch.isdigit())[-10:]
        known = {"".join(ch for ch in (c.get("phone") or "") if ch.isdigit())[-10:] for c in company["contacts"]}
        if digits and digits not in known:
            company["contacts"].insert(0, {"name": None, "designation": "Phone (Google Maps)", "email": None, "phone": phone})
    company["on_maps"] = True
    company["rating"] = maps.get("rating")
    company["rating_count"] = maps.get("rating_count")


# --- API Endpoint ---
@app.post("/extract", response_model=ContactExtractionResponse)
async def extract(request: QueryRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Accepts a text query plus optional details (location, industry, ...). The AI interprets the
    request and writes several searches, Tavily runs them, the AI picks the matching company
    websites, then each site's contact pages are read and contacts extracted (one AI call per
    company), and each company is scored.
    """
    errors: Dict[str, str] = {}
    user_query = request.query.strip()
    details = request.details.filled()

    # The same query with the same details was already run by this user: return the saved results.
    previous = (
        db.query(Query)
        .filter(Query.user_id == current_user.id, Query.query_text == user_query)
        .order_by(Query.created_at.desc())
        .all()
    )
    for existing in previous:
        if (existing.details or {}) == details:
            return _saved_query_response(existing, db, cached=True)

    timer = _StepTimer()
    stats = SearchStats()
    llm_usage = start_usage_tracking()

    # === STEP 1: Understand the request ===
    with timer.step("Understanding your request"):
        understanding = await understand_user_query(user_query, details)
    stats.search_queries = understanding["search_queries"]

    # === STEP 2: Web search ===
    with timer.step("Searching Google Maps & the web"):
        try:
            candidates, search_info = await find_candidates(understanding)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to search with Tavily: {str(e)}")

    stats.maps_results = search_info["maps_results"]
    stats.web_results = search_info["web_results"]
    stats.results_reviewed = stats.maps_results + stats.web_results
    if search_info["maps_error"]:
        errors["maps"] = f"Google Maps search failed, used web search only: {search_info['maps_error']}"

    # === STEP 3: Keep only matching companies ===
    with timer.step("Picking matching companies"):
        selected, rejected = await select_companies(user_query, understanding, candidates)
    stats.rejected = rejected
    stats.companies_selected = len(selected)
    if not selected:
        raise HTTPException(
            status_code=404,
            detail="No matching company websites found. Try a broader query or fewer details.",
        )

    base_inputs = [c["homepage"] for c in selected]
    by_home = {c["homepage"]: c for c in selected}
    snippets = {c["homepage"]: " ".join(filter(None, [c["title"], c["content"][:600]])) for c in selected}

    # === STEP 4: Read each company's homepage and contact pages ===
    with timer.step("Reading company websites"):
        with_site = [c["site"] for c in selected if c.get("site")]
        read = await read_websites(crawler, tavily, with_site)
        sites = {}
        for c in selected:
            if c.get("site"):
                sites[c["homepage"]] = read[c["site"]]
            else:  # Google Maps listing without a website
                sites[c["homepage"]] = {"pages": [], "socials": [], "source": "maps", "error": ""}
    stats.pages_crawled = sum(len(site["pages"]) for site in sites.values())
    stats.sites_blocked = sum(1 for site in sites.values() if site["source"] in ("tavily", "none"))
    for home, site in sites.items():
        if site["source"] == "tavily":
            errors[home] = f"Could not read the site ourselves ({site['error'] or 'no reason given'}); used Tavily's copy instead."
        elif site["source"] == "none":
            errors[home] = f"Could not read this site: {site['error'] or 'no pages returned'}"

    # === STEP 5: Pull contacts, summary and address (one AI call per company) ===
    with timer.step("Extracting contacts"):
        request_text = "; ".join(filter(None, [
            user_query,
            understanding.get("target_audience"),
            understanding.get("company_type") and f"type: {understanding['company_type']}",
            understanding.get("location") and f"location: {understanding['location']}",
        ]))
        companies = await extract_companies(sites, snippets, request_text)
    stats.pages_with_contacts = sum(c["pages_with_contacts"] for c in companies.values())
    stats.contacts_found = sum(len(c["contacts"]) for c in companies.values())

    # === STEP 6: Score each company ===
    contacts_found: Dict[str, PerSourceResult] = {}
    with timer.step("Scoring leads"):
        for home in base_inputs:
            company = companies[home]
            maps = by_home[home].get("maps")
            if maps:
                _apply_maps_listing(company, maps)
            score, reasons, breakdown = score_company(understanding, by_home[home], company, len(stats.search_queries))
            contacts_found[home] = PerSourceResult(
                socials=sites[home]["socials"],
                summary=company["summary"] or snippets.get(home, ""),
                contacts=[ContactInfo(**c) for c in company["contacts"]],
                fit_score=score,
                company_name=company["company_name"] or None,
                company_type=company["company_type"] or None,
                address=company["address"] or None,
                website=by_home[home].get("site"),
                maps_url=maps["maps_url"] if maps else None,
                rating=maps.get("rating") if maps else None,
                rating_count=maps.get("rating_count") if maps else None,
                score_reasons=reasons,
                score_breakdown=breakdown,
            )
    contacts_found = dict(sorted(contacts_found.items(), key=lambda kv: kv[1].fit_score, reverse=True))

    stats.total_seconds = timer.total
    stats.steps = timer.steps
    stats.llm_calls = llm_usage["calls"]
    stats.llm_failed = llm_usage["failed"]
    stats.llm_models = llm_usage["models"]

    # Store query and responses in DB
    db_query = Query(
        user_id=current_user.id,
        query_text=user_query,
        details=details,
        understanding=understanding,
        stats=stats.model_dump(),
    )
    db.add(db_query)
    db.commit()
    db.refresh(db_query)
    for base_url, result in contacts_found.items():
        db_response = Response(
            query_id=db_query.id,
            base_url=base_url,
            socials=result.socials,
            summary=result.summary,
            contacts=[contact.model_dump() for contact in result.contacts],
            fit_score=result.fit_score,
            errors=errors,
            meta={
                "company_name": result.company_name,
                "company_type": result.company_type,
                "address": result.address,
                "score_reasons": result.score_reasons,
                "score_breakdown": result.score_breakdown,
                "website": result.website,
                "maps_url": result.maps_url,
                "rating": result.rating,
                "rating_count": result.rating_count,
            },
        )
        db.add(db_response)
        db.flush()  # Assign ID
        result.response_id = db_response.id
    db.commit()

    # Append ML training records to the local JSONL file
    try:
        _append_jsonl_records(_build_ml_jsonl_records(user_query, contacts_found))
    except Exception:
        # Fail-soft: don't block API on data logging issues
        pass

    return ContactExtractionResponse(
        contacts_found=contacts_found,
        errors=errors,
        query_id=db_query.id,
        query=user_query,
        details=details,
        understanding=understanding,
        stats=stats,
    )

@app.get("/chat_history", response_model=List[ChatHistoryItem])
async def get_chat_history(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    queries = db.query(Query).filter(Query.user_id == current_user.id).order_by(Query.created_at.desc()).all()
    return [ChatHistoryItem(id=q.id, query_text=q.query_text, created_at=q.created_at) for q in queries]

@app.get("/query/{query_id}/responses", response_model=ContactExtractionResponse)
async def get_query_responses(query_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(Query).filter(Query.id == query_id, Query.user_id == current_user.id).first()
    if not query:
        raise HTTPException(status_code=404, detail="Query not found")
    return _saved_query_response(query, db)

@app.post("/score")
async def score_lead(request: LeadRequest, current_user: User = Depends(get_current_user)):
    """
    Score a lead based on query, organization summary, and contact info.
    """
    fit_score = predict_fit_score(request.query, {"org_summary": request.org_summary, "contact_info": request.contact_info})
    return {"fit_score": fit_score}

@app.post("/feedback/{response_id}")
async def add_feedback(response_id: int, feedback: FeedbackRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Add user feedback to a response for training data.
    """
    response = db.query(Response).filter(Response.id == response_id).first()
    if not response:
        raise HTTPException(status_code=404, detail="Response not found")
    if response.query.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized")
    response.user_feedback = feedback.feedback
    db.commit()
    # Append feedback-enriched record to the local JSONL file
    try:
        # Rebuild a single record from this response with user_feedback
        query = response.query
        # Choose first contact, map designation to contact_title
        first_contact = None
        if isinstance(response.contacts, list) and response.contacts:
            first_contact = response.contacts[0]
        contact_info = {
            "email": (first_contact.get("email") if isinstance(first_contact, dict) else None),
            "phone": (first_contact.get("phone") if isinstance(first_contact, dict) else None),
            "contact_title": (first_contact.get("designation") if isinstance(first_contact, dict) else None),
        }
        record = {
            "original_user_query": query.query_text,
            "org_summary": response.summary or "",
            "contact_info": contact_info,
            "user_feedback": feedback.feedback or "",
        }
        _append_jsonl_records([record])
    except Exception:
        # Fail-soft
        pass
    return {"message": "Feedback added successfully"}

@app.post("/generate_email", response_model=EmailResponse)
async def generate_email_endpoint(request: EmailGenerateRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Generate email content using Gemini.
    """
    query = db.query(Query).filter(Query.id == request.query_id, Query.user_id == current_user.id).first()
    if not query:
        raise HTTPException(status_code=404, detail="Query not found")
    try:
        return await generate_email_content(
            query.query_text,
            request.summary,
            details=query.details or {},
            company_url=request.company_url,
            contact_name=request.contact_name,
            contact_designation=request.contact_designation,
        )
    except LLMUnavailableError as e:
        raise HTTPException(status_code=429, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not generate the email: {str(e)[:300]}")