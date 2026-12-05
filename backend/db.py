import psycopg2
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, Float, ForeignKey, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from datetime import datetime
from dotenv import load_dotenv
import os

load_dotenv()

# Database connection parameters
DB_HOST = os.getenv("DB_HOST")
DB_NAME = "postgres"  
DB_USER = "postgres"  
DB_PASSWORD = "postgres" 
DB_PORT = 5432  

# SQLAlchemy setup
DATABASE_URL = f"postgresql+psycopg2://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# User model
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

# Query model
class Query(Base):
    __tablename__ = "queries"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    query_text = Column(String, nullable=False)
    details = Column(JSON, nullable=True)        # optional form fields (location, industry, sender info, ...)
    understanding = Column(JSON, nullable=True)  # how the AI interpreted the request
    stats = Column(JSON, nullable=True)          # timings and counts for the search
    created_at = Column(DateTime, default=datetime.utcnow)
    user = relationship("User")

# Response model
class Response(Base):
    __tablename__ = "responses"
    id = Column(Integer, primary_key=True, index=True)
    query_id = Column(Integer, ForeignKey("queries.id"), nullable=False)
    base_url = Column(String, nullable=False)
    socials = Column(JSON, nullable=True)
    summary = Column(String, nullable=True)
    contacts = Column(JSON, nullable=True)
    fit_score = Column(Float, nullable=True)
    errors = Column(JSON, nullable=True)
    user_feedback = Column(String, nullable=True)
    meta = Column(JSON, nullable=True)  # company name, type, address, score reasons and breakdown
    created_at = Column(DateTime, default=datetime.utcnow)
    query = relationship("Query")

# Create tables
Base.metadata.create_all(bind=engine)

# create_all() does not add columns to tables that already exist, so add new ones here.
with engine.begin() as _conn:
    for _col in ("details", "understanding", "stats"):
        _conn.exec_driver_sql(f"ALTER TABLE queries ADD COLUMN IF NOT EXISTS {_col} JSON")
    _conn.exec_driver_sql("ALTER TABLE responses ADD COLUMN IF NOT EXISTS meta JSON")

# Dependency to get DB session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

try:
    # Establish the connection
    conn = psycopg2.connect(
        host=DB_HOST,
        database=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        port=DB_PORT
    )
    print("done")

except psycopg2.Error as e:
    print(f"Error connecting to PostgreSQL: {e}")