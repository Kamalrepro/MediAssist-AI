"""Encrypted document storage. 'database' (default) keeps the encrypted blob in Postgres so nothing is lost on
free hosts with ephemeral disks. 'local' writes encrypted files to a mounted volume. An S3-compatible backend
(Cloudflare R2, Supabase Storage) can be added behind the same three functions."""
import os
import uuid

from ..config import get_settings
from ..crypto import decrypt_bytes, encrypt_bytes
from ..models import Document


def save_document(doc: Document, data: bytes) -> None:
    settings = get_settings()
    token = encrypt_bytes(data)
    if settings.storage_backend == "local":
        os.makedirs(settings.local_storage_dir, exist_ok=True)
        key = f"{uuid.uuid4()}.bin"
        with open(os.path.join(settings.local_storage_dir, key), "wb") as fh:
            fh.write(token)
        doc.storage_key, doc.encrypted_blob = key, None
    else:
        doc.storage_key, doc.encrypted_blob = None, token


def load_document(doc: Document) -> bytes:
    if doc.encrypted_blob is not None:
        return decrypt_bytes(doc.encrypted_blob)
    path = os.path.join(get_settings().local_storage_dir, doc.storage_key or "")
    with open(path, "rb") as fh:
        return decrypt_bytes(fh.read())


def delete_document_data(doc: Document) -> None:
    if doc.storage_key:
        try:
            os.remove(os.path.join(get_settings().local_storage_dir, doc.storage_key))
        except FileNotFoundError:
            pass
    doc.encrypted_blob = None
