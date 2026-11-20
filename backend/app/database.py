import logging
from pathlib import Path
import os

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings, BACKEND_DIR

logger = logging.getLogger("healthsnap.database")

# ==============================================================================
# 1. SQLAlchemy (SQLite / PostgreSQL) Configuration
# ==============================================================================
def _normalize_database_url(url: str) -> str:
    """Accept the URL shapes hosting providers hand out for PostgreSQL."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    # A relative SQLite path ("sqlite:///./healthsnap.db") depends on the directory the
    # server was started from, so starting it elsewhere would silently create a second,
    # empty database. Anchor relative paths to the backend folder instead.
    if url.startswith("sqlite:///") and not url.startswith("sqlite:///:memory:"):
        raw_path = url[len("sqlite:///"):]
        if raw_path and not raw_path.startswith("/") and not Path(raw_path).is_absolute():
            url = f"sqlite:///{(BACKEND_DIR / raw_path).as_posix()}"
    return url


# The default SQLite file lives next to the backend code so it is the same file
# no matter which directory uvicorn is started from.
_DEFAULT_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'healthsnap.db').as_posix()}"
DATABASE_URL = _normalize_database_url(os.getenv("DATABASE_URL", "").strip() or _DEFAULT_SQLITE_URL)

# SQLite on a web service (especially on network-mounted disks) hits
# "database is locked" under concurrency. Enable WAL journaling, a generous
# busy timeout, and use NullPool so we never hold stale pooled connections.
connect_args = {}
pool_kwargs = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False, "timeout": 30}
    pool_kwargs = {"poolclass": NullPool}
    # Make sure the folder for the DB file exists (e.g. a freshly mounted /data disk).
    _db_path = DATABASE_URL.replace("sqlite:///", "", 1)
    if _db_path and not _db_path.startswith(":memory:"):
        Path(_db_path).parent.mkdir(parents=True, exist_ok=True)
else:
    pool_kwargs = {"pool_pre_ping": True}

engine = create_engine(DATABASE_URL, connect_args=connect_args, **pool_kwargs)

if DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def set_sqlite_pragmas(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    """
    FastAPI dependency that provides an isolated SQLAlchemy database session.
    """
    db_session = SessionLocal()
    try:
        yield db_session
    finally:
        db_session.close()


# ==============================================================================
# 2. MongoDB Support (optional, only used by the reports module)
# ==============================================================================
# Disabled unless MONGODB_URI is set (and `pip install pymongo`). Previously the
# app tried to reach mongodb://localhost on every start-up.
client = None
db = None
users_collection = None
food_collection = None
activity_collection = None
sleep_collection = None
checkins_collection = None
wellness_collection = None
ai_insights_collection = None

if settings.MONGODB_URI:
    try:
        from pymongo import MongoClient
        client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=2000)
        client.admin.command('ping')
        db = client[settings.MONGODB_DATABASE]

        users_collection = db["users"]
        food_collection = db["food_records"]
        activity_collection = db["activity_records"]
        sleep_collection = db["sleep_records"]
        checkins_collection = db["checkins"]
        wellness_collection = db["wellness_records"]
        ai_insights_collection = db["ai_insights"]
        logger.info("Connected to MongoDB database '%s'", settings.MONGODB_DATABASE)
    except Exception as mongo_err:
        logger.warning("MONGODB_URI is set but MongoDB is unavailable (%s). Using SQL storage only.", mongo_err)


def serialize_doc(doc: dict) -> dict:
    """
    Utility to serialize MongoDB BSON documents into JSON-compatible dicts.
    Converts ObjectId to string 'id'.
    """
    if not doc:
        return None
    d = dict(doc)
    if "_id" in d:
        d["id"] = str(d.pop("_id"))
    return d
