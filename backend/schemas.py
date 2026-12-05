from typing import Any, List, Dict, Optional
from pydantic import BaseModel, Field
from datetime import datetime


class URLRequest(BaseModel):
    urls: List[str] = Field(..., example=["https://crawl4ai.com", "https://python.org"])


class ContactInfo(BaseModel):
    name: Optional[str] = Field(None, description="The full name of the contact person.")
    designation: Optional[str] = Field(None, description="The job title or designation.")
    email: Optional[str] = Field(None, description="The contact's email address.")
    phone: Optional[str] = Field(None, description="The contact's phone number.")


class SearchDetails(BaseModel):
    """Optional details the user can give alongside the free-text query. Empty fields are ignored."""
    # Used to steer the search
    location: Optional[str] = Field(None, example="Delhi, India")
    industry: Optional[str] = Field(None, example="Sanitaryware")
    company_type: Optional[str] = Field(None, example="Manufacturer")
    outreach_goal: Optional[str] = Field(None, example="Buy from them")
    # Used when writing the outreach email
    sender_name: Optional[str] = None
    sender_company: Optional[str] = None
    sender_offer: Optional[str] = Field(None, description="What the user offers or needs, in their own words")

    def filled(self) -> Dict[str, str]:
        return {k: v.strip() for k, v in self.model_dump().items() if isinstance(v, str) and v.strip()}


class SearchStep(BaseModel):
    name: str
    seconds: float


class SearchStats(BaseModel):
    total_seconds: float = 0.0
    steps: List[SearchStep] = []
    search_queries: List[str] = []
    results_reviewed: int = 0
    maps_results: int = Field(0, description="Google Maps businesses found")
    web_results: int = Field(0, description="Web search results found")
    companies_selected: int = 0
    pages_crawled: int = 0
    pages_with_contacts: int = 0
    contacts_found: int = 0
    sites_blocked: int = Field(0, description="Sites that refused our crawler; Tavily's copy was used instead")
    llm_calls: int = 0
    llm_failed: int = Field(0, description="AI requests refused (rate limits etc.) and retried on another model")
    llm_models: Dict[str, int] = Field(default_factory=dict, description="Which AI models answered, and how often")
    rejected: Dict[str, str] = Field(default_factory=dict, description="Search results left out, with the reason")


class PerSourceResult(BaseModel):
    socials: List[str]
    summary: str = Field(default="", description="Website summary for this source")
    contacts: List[ContactInfo]
    fit_score: float = Field(default=0.0, description="Lead score, 0-100")
    response_id: Optional[int] = Field(None, description="Database ID for feedback")
    company_name: Optional[str] = None
    company_type: Optional[str] = None
    address: Optional[str] = None
    score_reasons: List[str] = Field(default_factory=list)
    score_breakdown: Dict[str, float] = Field(default_factory=dict)
    website: Optional[str] = None
    maps_url: Optional[str] = None
    rating: Optional[float] = None
    rating_count: Optional[int] = None


class ContactExtractionResponse(BaseModel):
    contacts_found: Dict[str, PerSourceResult]
    errors: Dict[str, str]
    query_id: Optional[int] = None
    query: Optional[str] = None
    details: Dict[str, str] = Field(default_factory=dict)
    understanding: Dict[str, Any] = Field(default_factory=dict, description="How the AI interpreted the request")
    stats: Optional[SearchStats] = None
    cached: bool = False


class QueryRequest(BaseModel):
    query: str = Field(..., example="best CRM tools for startups")
    details: SearchDetails = Field(default_factory=SearchDetails)


class SearchQueriesResponse(BaseModel):
    queries: List[str]


class UserCreate(BaseModel):
    email: str
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    email: Optional[str] = None


class FeedbackRequest(BaseModel):
    feedback: str  # e.g., "Good Fit", "Bad Fit"


class ChatHistoryItem(BaseModel):
    id: int
    query_text: str
    created_at: datetime


class EmailGenerateRequest(BaseModel):
    query_id: int
    summary: str
    company_url: Optional[str] = None
    contact_name: Optional[str] = None
    contact_designation: Optional[str] = None


class EmailResponse(BaseModel):
    subject: str
    body: str


