"""Application-level encryption for medical documents and sensitive fields (Fernet: AES-128-CBC + HMAC-SHA256)."""
import base64
import hashlib
import json
from functools import lru_cache
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.types import LargeBinary, TypeDecorator

from .config import get_settings


@lru_cache
def _fernet() -> Fernet:
    s = get_settings()
    key = s.document_encryption_key
    if not key:
        if s.is_production:
            raise RuntimeError("DOCUMENT_ENCRYPTION_KEY must be set in production")
        # Development/test fallback derived from the JWT secret so local runs still encrypt.
        key = base64.urlsafe_b64encode(hashlib.sha256(("dev-doc-key:" + s.jwt_secret).encode()).digest()).decode()
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_bytes(data: bytes) -> bytes:
    return _fernet().encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    try:
        return _fernet().decrypt(token)
    except InvalidToken as exc:  # wrong key or tampered data
        raise ValueError("Encrypted data could not be decrypted") from exc


class EncryptedJSON(TypeDecorator):
    """Stores any JSON-serialisable value encrypted in a binary column."""

    impl = LargeBinary
    cache_ok = True

    def process_bind_param(self, value: Any, dialect):  # noqa: D401
        if value is None:
            return None
        return encrypt_bytes(json.dumps(value, ensure_ascii=False).encode())

    def process_result_value(self, value: Any, dialect):
        if value is None:
            return None
        return json.loads(decrypt_bytes(bytes(value)).decode())
