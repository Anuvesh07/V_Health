import hashlib
import hmac
import json

import pytest

from dispatch_identity import verified_subject_id

SUBJECT = "550e8400-e29b-41d4-a716-446655440000"
SECRET = "livekit-server-secret"


def metadata(subject=SUBJECT, secret=SECRET):
    signature = hmac.new(
        secret.encode(), f"v-memory:{subject}".encode(), hashlib.sha256
    ).hexdigest()
    return json.dumps({"subject_id": subject, "signature": signature})


def test_signed_metadata_returns_the_private_subject():
    assert verified_subject_id(metadata(), SECRET) == SUBJECT


def test_python_verifier_accepts_the_web_signature_contract():
    web_metadata = json.dumps(
        {
            "subject_id": SUBJECT,
            "signature": "366a59c93b045edcd04cef8a0c9e1557b32e896dbe5ca1797c08227ebc89181b",
        }
    )
    assert verified_subject_id(web_metadata, "server-secret") == SUBJECT


@pytest.mark.parametrize(
    "value",
    ["", "{}", '{"subject_id":"not-a-uuid","signature":"bad"}', metadata(secret="wrong")],
)
def test_missing_malformed_or_tampered_metadata_fails_safely(value):
    with pytest.raises((KeyError, TypeError, ValueError, json.JSONDecodeError)):
        verified_subject_id(value, SECRET)
