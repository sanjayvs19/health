"""Database connection: Google Firebase (Cloud Firestore).

Needs a service account key from the Firebase console. Provide it either as

* ``FIREBASE_CREDENTIALS``       path to the key file (default: backend/firebase-key.json)
* ``FIREBASE_CREDENTIALS_JSON``  the file's contents, for hosting dashboards
"""
import json
import logging
import os
import threading
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy.orm import declarative_base

from app.config import BACKEND_DIR
from app.firestore_session import FirestoreSession

logger = logging.getLogger("healthsnap.database")

# The model classes describe the fields stored in each Firestore collection.
Base = declarative_base()

_client = None
_lock = threading.Lock()


def _load_credentials():
    from firebase_admin import credentials

    inline = os.getenv("FIREBASE_CREDENTIALS_JSON", "").strip()
    if inline:
        return credentials.Certificate(json.loads(inline))

    path = Path(os.getenv("FIREBASE_CREDENTIALS", "").strip() or "firebase-key.json")
    if not path.is_absolute():
        path = BACKEND_DIR / path
    if not path.is_file():
        raise FileNotFoundError(f"Firebase key file not found: {path}")
    return credentials.Certificate(str(path))


def get_client():
    """Connect on first use, so the server can start before Firebase is set up."""
    global _client
    with _lock:
        if _client is None:
            import firebase_admin
            from firebase_admin import firestore

            if not firebase_admin._apps:
                firebase_admin.initialize_app(_load_credentials())
            _client = firestore.client()
    return _client


def get_db():
    """FastAPI dependency that provides a database session for one request."""
    try:
        client = get_client()
    except Exception as err:
        logger.error("Could not connect to Firebase: %s", err)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The database is not set up yet. Add your Firebase key and restart the server.",
        )
    session = FirestoreSession(client)
    try:
        yield session
    finally:
        session.close()
