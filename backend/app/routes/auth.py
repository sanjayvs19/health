import json
import secrets
import hashlib
from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.password_reset import PasswordResetToken
from app.schemas.auth import UserSignUp, UserLogin, ForgotPasswordRequest, ResetPasswordRequest, Token, UserResponse
from app.utils.security import verify_password, get_password_hash, create_access_token
from app.utils.dependencies import get_current_user
from app.utils.mailer import send_email

router = APIRouter(prefix="/auth", tags=["Authentication"])

RESET_TOKEN_MINUTES = 30

def format_user_response(user: User) -> UserResponse:
    goals = []
    if user.goals:
        try:
            goals = json.loads(user.goals)
        except Exception:
            goals = []
    
    settings = {}
    if user.settings:
        try:
            settings = json.loads(user.settings)
        except Exception:
            settings = {}

    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        avatar_url=user.avatar_url,
        goals=goals,
        settings=settings,
        created_at=user.created_at
    )

@router.post("/signup", response_model=Token, status_code=status.HTTP_201_CREATED)
def signup(user_data: UserSignUp, db: Session = Depends(get_db)):
    """
    Register a new user account:
    - Checks for duplicate email
    - Securely hashes password
    - Stores user in SQLite database
    - Generates and returns JWT access token + user details
    """
    existing_user = db.query(User).filter(User.email == user_data.email.lower()).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists. Please sign in instead."
        )

    hashed_pw = get_password_hash(user_data.password)
    new_user = User(
        email=user_data.email.lower(),
        full_name=user_data.full_name.strip(),
        hashed_password=hashed_pw
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token = create_access_token(subject=new_user.email)
    return Token(
        access_token=token,
        token_type="bearer",
        user=format_user_response(new_user)
    )

@router.post("/login", response_model=Token)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    """
    Authenticate user credentials:
    - Verifies email and password hash
    - Returns JWT access token + user details
    """
    user = db.query(User).filter(User.email == credentials.email.lower()).first()
    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password. Please verify your credentials and try again.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    token = create_access_token(subject=user.email)
    return Token(
        access_token=token,
        token_type="bearer",
        user=format_user_response(user)
    )

@router.post("/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):
    """
    Begin password recovery:
    - Generates a short-lived reset key and stores only its hash
    - E-mails the key to the account owner (when SMTP is configured)
    - Always answers the same way, whether or not the e-mail is registered, so
      the endpoint cannot be used to discover who has an account
    The key is only ever returned in the response when EXPOSE_RESET_TOKEN=true
    (local development without SMTP).
    """
    user = db.query(User).filter(User.email == data.email.lower()).first()

    response = {
        "message": (
            "If an account exists for this email, a reset key has been sent to it. "
            f"The key expires in {RESET_TOKEN_MINUTES} minutes."
            if settings.SMTP_ENABLED else
            "Password reset by e-mail is not set up on this server yet. "
            "Please contact the site administrator."
        ),
        "email_delivery": settings.SMTP_ENABLED,
        "reset_token": None,
    }

    if not user:
        return response

    raw_token = secrets.token_urlsafe(32)
    db.query(PasswordResetToken).filter(PasswordResetToken.email == user.email).delete()
    db.add(PasswordResetToken(
        email=user.email,
        token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
        expires_at=datetime.utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES)
    ))
    db.commit()

    if settings.SMTP_ENABLED:
        background_tasks.add_task(
            send_email,
            user.email,
            f"Your {settings.PROJECT_NAME} password reset key",
            (
                f"Hi {user.full_name},\n\n"
                f"Use this key to choose a new {settings.PROJECT_NAME} password "
                f"(valid for {RESET_TOKEN_MINUTES} minutes):\n\n"
                f"    {raw_token}\n\n"
                "If you did not ask for this, you can ignore this e-mail - "
                "your password has not been changed.\n"
            ),
        )

    if settings.EXPOSE_RESET_TOKEN:
        response["reset_token"] = raw_token
        response["message"] = (
            f"Development mode: your reset key is shown below (valid for {RESET_TOKEN_MINUTES} minutes)."
        )
        response["email_delivery"] = False

    return response

@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """
    Finish password recovery with a valid reset key:
    - Validates the key hasn't expired or been used
    - Updates the account password with a fresh hash
    """
    email = data.email.lower()
    token_hash = hashlib.sha256(data.token.encode()).hexdigest()

    record = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.email == email,
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used == False,
            PasswordResetToken.expires_at > datetime.utcnow()
        )
        .first()
    )

    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset key is invalid or has expired. Please request a new one."
        )

    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No account was found for this email."
        )

    user.hashed_password = get_password_hash(data.new_password)
    record.used = True
    db.commit()

    return {"message": "Your password has been updated. You can now sign in with your new password."}

@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Get current authenticated user info"""
    return format_user_response(current_user)

@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    """
    Logout endpoint. Client discards the token.
    """
    return {"message": "Successfully logged out from HealthSnap session."}
