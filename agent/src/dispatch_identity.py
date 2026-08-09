"""Verification boundary for private caller identity dispatch metadata."""

import hashlib
import hmac
import json
from uuid import UUID


def verified_subject_id(metadata_json: str, signing_secret: str) -> str:
    if not signing_secret:
        raise ValueError("dispatch signing secret is missing")
    metadata = json.loads(metadata_json or "{}")
    subject_id = str(UUID(metadata["subject_id"], version=4))
    signature = metadata["signature"]
    if not isinstance(signature, str):
        raise TypeError("dispatch signature is invalid")
    expected = hmac.new(
        signing_secret.encode("utf-8"),
        f"v-memory:{subject_id}".encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(signature, expected):
        raise ValueError("dispatch signature is invalid")
    return subject_id
