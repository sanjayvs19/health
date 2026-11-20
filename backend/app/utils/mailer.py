"""Minimal SMTP mailer (standard library only).

Configure with SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASSWORD / SMTP_FROM.
Any SMTP provider works (Gmail app password, Brevo, Mailgun, Resend SMTP, ...).
"""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import settings

logger = logging.getLogger("healthsnap.mailer")


def send_email(to_address: str, subject: str, body: str) -> bool:
    """Send a plain-text e-mail. Returns False (and logs) instead of raising."""
    if not settings.SMTP_ENABLED:
        return False

    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to_address
    message["Subject"] = subject
    message.set_content(body)

    try:
        if settings.SMTP_PORT == 465:
            with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20,
                                  context=ssl.create_default_context()) as smtp:
                _login_and_send(smtp, message)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as smtp:
                if settings.SMTP_STARTTLS:
                    smtp.starttls(context=ssl.create_default_context())
                _login_and_send(smtp, message)
        return True
    except Exception:
        logger.exception("Could not send e-mail to %s", to_address)
        return False


def _login_and_send(smtp: smtplib.SMTP, message: EmailMessage) -> None:
    if settings.SMTP_USER:
        smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
    smtp.send_message(message)
