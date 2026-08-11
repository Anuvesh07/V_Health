from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from outbound_calls import (
    InMemorySuppressionStore,
    MongoSuppressionStore,
    OutboundCallError,
    build_outbound_dial_plan,
    classify_amd_outcome,
    classify_disconnect_outcome,
    classify_sip_outcome,
    is_opt_out_request,
    opening_script,
    parse_outbound_metadata,
    voicemail_script,
)


def metadata(
    *,
    language="english",
    expires_in=300,
    secret="secret",
    destination="+919876543210",
):
    now = datetime(2026, 8, 11, 8, tzinfo=timezone.utc)
    payload = {
        "call_id": str(uuid4()),
        "destination": destination,
        "destination_kind": "sip" if "@" in destination else "phone",
        "purpose": "triage-follow-up",
        "language": language,
        "attempt": 1,
        "authorized_at": now.isoformat(),
        "expires_at": int((now + timedelta(seconds=expires_in)).timestamp()),
    }
    encoded = (
        base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode())
        .decode()
        .rstrip("=")
    )
    signature = (
        base64.urlsafe_b64encode(
            hmac.new(secret.encode(), encoded.encode(), hashlib.sha256).digest()
        )
        .decode()
        .rstrip("=")
    )
    return json.dumps(
        {"kind": "v-health-outbound-v1", "payload": encoded, "signature": signature}
    ), now


def test_signed_metadata_is_validated_and_expires():
    raw, now = metadata()
    context = parse_outbound_metadata(raw, "secret", now=lambda: now)
    assert context is not None
    assert context.destination == "+919876543210"
    assert context.destination_kind == "phone"
    assert context.participant_identity.startswith("sip-outbound-")

    tampered = raw.replace("signature", "signature-x")
    with pytest.raises(OutboundCallError):
        parse_outbound_metadata(tampered, "secret", now=lambda: now)

    expired, now = metadata(expires_in=-1)
    with pytest.raises(OutboundCallError, match="expired"):
        parse_outbound_metadata(expired, "secret", now=lambda: now)


@pytest.mark.parametrize("language", ["english", "hindi", "hinglish"])
def test_opening_identifies_caller_reason_and_opt_out_in_first_two_sentences(language):
    raw, now = metadata(language=language)
    context = parse_outbound_metadata(raw, "secret", now=lambda: now)
    assert context is not None
    opening = opening_script(context)
    sentences = [sentence.strip() for sentence in re.split(r"[.!?।]+", opening) if sentence.strip()]
    first_two = " ".join(sentences[:2]).casefold()
    assert "v" in first_two
    assert "health" in first_two
    assert any(word in first_two for word in ("stop", "रुकिए"))


def test_hindi_and_hinglish_scripts_do_not_romanize_hindi():
    for language in ("hindi", "hinglish"):
        raw, now = metadata(language=language)
        context = parse_outbound_metadata(raw, "secret", now=lambda current=now: current)
        assert context is not None
        combined = opening_script(context) + voicemail_script(context)
        assert "namaste" not in combined.casefold()
        assert "नमस्ते" in combined


@pytest.mark.asyncio
async def test_opt_out_is_persistent_for_the_store():
    store = InMemorySuppressionStore()
    assert await store.is_suppressed("+919876543210") is False
    await store.suppress("+919876543210", "opt-out")
    assert await store.is_suppressed("+919876543210") is True
    assert is_opt_out_request("Stop") is True
    assert is_opt_out_request("Please stop calling me") is True
    assert is_opt_out_request("दोबारा कॉल मत करो") is True


def test_outcome_policy_defines_busy_no_answer_voicemail_and_hangup_rules():
    busy = classify_sip_outcome(486, "Busy Here")
    no_answer = classify_sip_outcome(408, "Request Timeout")
    voicemail = classify_amd_outcome("machine-vm")
    hangup = classify_disconnect_outcome(4.5)
    assert (busy.retry_allowed, busy.retry_after_seconds, busy.max_attempts) == (
        True,
        1800,
        2,
    )
    assert (no_answer.retry_allowed, no_answer.retry_after_seconds) == (True, 14400)
    assert voicemail.retry_allowed is False
    assert (hangup.name, hangup.retry_allowed) == ("immediate-hangup", False)
    assert classify_amd_outcome("machine-ivr").name == "failed"


class FakeCollection:
    def __init__(self) -> None:
        self.documents = {}
        self.fail_writes = False

    def find_one(self, query):
        return self.documents.get(query["_id"])

    def replace_one(self, query, document, *, upsert):
        assert upsert is True
        if self.fail_writes:
            raise RuntimeError("database unavailable")
        self.documents[query["_id"]] = document


class FakeMongoClient:
    def __init__(self, collection: FakeCollection) -> None:
        self.collection = collection
        self.admin = self

    def command(self, name):
        assert name == "ping"

    def __getitem__(self, name):
        if name == "v_health":
            return self
        assert name == "outbound_suppression"
        return self.collection


@pytest.mark.asyncio
async def test_mongo_suppression_hashes_numbers_and_fails_closed():
    collection = FakeCollection()
    client = FakeMongoClient(collection)
    store = MongoSuppressionStore(
        "mongodb://example.test",
        "stable-suppression-key",
        client_factory=lambda *_args, **_kwargs: client,
    )

    await store.suppress("+919876543210", "opt-out")
    assert await store.is_suppressed("+919876543210") is True
    assert "+919876543210" not in json.dumps(collection.documents, default=str)

    collection.fail_writes = True
    with pytest.raises(OutboundCallError, match="temporarily unavailable"):
        await store.suppress("+919876543211", "wrong-person")
    assert await store.is_suppressed("+919876543211") is True
    assert await store.is_suppressed("+919876543212") is True


def test_linphone_destination_is_canonical_and_rejects_unsafe_uris():
    raw, now = metadata(destination="Demo.User@SIP.LINPHONE.ORG")
    context = parse_outbound_metadata(raw, "secret", now=lambda: now)
    assert context is not None
    assert context.destination == "sip:demo.user@sip.linphone.org"
    assert context.destination_kind == "sip"

    for unsafe in (
        "sip:user@sip.linphone.org;transport=udp",
        "sip:user:password@sip.linphone.org",
        "sip:user@127.0.0.1",
    ):
        raw, now = metadata(destination=unsafe)
        with pytest.raises(OutboundCallError):
            parse_outbound_metadata(raw, "secret", now=lambda current=now: current)


def test_dial_plan_uses_stored_trunk_for_phone_and_linphone(monkeypatch):
    phone_raw, now = metadata()
    phone_context = parse_outbound_metadata(phone_raw, "secret", now=lambda: now)
    assert phone_context is not None
    monkeypatch.setenv("LIVEKIT_SIP_OUTBOUND_TRUNK_ID", "ST_example123")
    phone_plan = build_outbound_dial_plan(phone_context)
    assert phone_plan.trunk_id == "ST_example123"

    sip_raw, now = metadata(destination="sip:demo.user@sip.linphone.org")
    sip_context = parse_outbound_metadata(sip_raw, "secret", now=lambda: now)
    assert sip_context is not None
    sip_plan = build_outbound_dial_plan(sip_context)
    assert sip_plan.trunk_id == "ST_example123"
    assert sip_plan.sip_call_to == "demo.user"

    monkeypatch.delenv("LIVEKIT_SIP_OUTBOUND_TRUNK_ID")
    with pytest.raises(OutboundCallError, match="stored outbound trunk"):
        build_outbound_dial_plan(sip_context)
