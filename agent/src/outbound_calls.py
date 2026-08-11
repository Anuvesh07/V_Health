"""Consent-gated outbound call context, suppression, and outcome policy.

The agent entrypoint gets one validated context from this deep module. It does
not need to understand metadata signatures, destination validation, native-script
openings, suppression storage, or provider-specific SIP outcomes.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Protocol, cast
from uuid import UUID

OutboundPurpose = Literal["medication-reminder", "vaccination-reminder", "triage-follow-up"]
OutboundLanguage = Literal["english", "hindi", "hinglish"]
OutboundDestinationKind = Literal["phone", "sip"]
CallOutcomeName = Literal[
    "answered",
    "busy",
    "no-answer",
    "voicemail",
    "mailbox-unavailable",
    "immediate-hangup",
    "blocked",
    "failed",
]

_E164 = re.compile(r"^\+[1-9]\d{7,14}$")
_LINPHONE_SIP = re.compile(
    r"^(?:sip:)?([a-z0-9_.-]{1,64})@sip\.linphone\.org$",
    re.IGNORECASE,
)
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
_PURPOSES = {
    "medication-reminder",
    "vaccination-reminder",
    "triage-follow-up",
}
_LANGUAGES = {"english", "hindi", "hinglish"}


class OutboundCallError(RuntimeError):
    """A safe, normalized outbound calling failure."""


@dataclass(frozen=True)
class OutboundCallContext:
    call_id: str
    destination: str
    destination_kind: OutboundDestinationKind
    purpose: OutboundPurpose
    language: OutboundLanguage
    attempt: int
    authorized_at: datetime
    expires_at: datetime

    @property
    def participant_identity(self) -> str:
        return f"sip-outbound-{self.call_id}"


@dataclass(frozen=True)
class CallOutcome:
    name: CallOutcomeName
    retry_allowed: bool
    retry_after_seconds: int | None
    max_attempts: int


@dataclass(frozen=True)
class OutboundDialPlan:
    trunk_id: str
    sip_call_to: str


class SuppressionStore(Protocol):
    async def is_suppressed(self, destination: str) -> bool: ...

    async def suppress(self, destination: str, reason: str) -> None: ...


class InMemorySuppressionStore:
    def __init__(self) -> None:
        self._destinations: set[str] = set()

    async def is_suppressed(self, destination: str) -> bool:
        return destination in self._destinations

    async def suppress(self, destination: str, reason: str) -> None:
        del reason
        self._destinations.add(destination)


class MongoSuppressionStore:
    """Store irreversible outreach suppression without storing call destinations."""

    def __init__(
        self,
        uri: str,
        key: str,
        *,
        database_name: str = "v_health",
        collection_name: str = "outbound_suppression",
        client_factory: Callable[..., Any] | None = None,
    ) -> None:
        if not uri.strip() or len(key) < 16:
            raise OutboundCallError("MongoDB and a stable outbound suppression key are required.")
        self._key = key.encode("utf-8")
        self._local_suppressed: set[str] = set()
        self._fail_closed = False
        try:
            if client_factory is None:
                from pymongo import MongoClient

                client_factory = MongoClient
            self._client = client_factory(
                uri,
                serverSelectionTimeoutMS=3_000,
                connectTimeoutMS=3_000,
                tz_aware=True,
            )
            self._client.admin.command("ping")
            self._collection = self._client[database_name][collection_name]
        except Exception as cause:
            raise OutboundCallError(
                "Outbound suppression storage could not be initialized."
            ) from cause

    @classmethod
    def from_environment(cls) -> MongoSuppressionStore:
        return cls(
            os.getenv("MONGODB_URI", ""),
            os.getenv("OUTBOUND_SUPPRESSION_KEY", "") or os.getenv("LIVEKIT_API_SECRET", ""),
            database_name=os.getenv("MONGODB_DATABASE", "v_health"),
            collection_name=os.getenv(
                "MONGODB_OUTBOUND_SUPPRESSION_COLLECTION",
                "outbound_suppression",
            ),
        )

    def _identity(self, destination: str) -> str:
        _, canonical = validate_outbound_destination(destination)
        return hmac.new(self._key, canonical.encode(), hashlib.sha256).hexdigest()

    def _is_suppressed_sync(self, destination: str) -> bool:
        identity = self._identity(destination)
        if identity in self._local_suppressed or self._fail_closed:
            return True
        try:
            return self._collection.find_one({"_id": identity}) is not None
        except Exception as cause:
            self._fail_closed = True
            raise OutboundCallError(
                "Outbound suppression storage is temporarily unavailable."
            ) from cause

    def _suppress_sync(self, destination: str, reason: str) -> None:
        safe_reason = "opt-out" if reason == "opt-out" else "wrong-person"
        identity = self._identity(destination)
        # Honor the request in this worker even if MongoDB fails mid-call. Any
        # storage failure then closes the gate for every later outbound call.
        self._local_suppressed.add(identity)
        try:
            self._collection.replace_one(
                {"_id": identity},
                {
                    "_id": identity,
                    "reason": safe_reason,
                    "suppressed_at": datetime.now(timezone.utc),
                    "schema_version": 1,
                },
                upsert=True,
            )
        except Exception as cause:
            self._fail_closed = True
            raise OutboundCallError(
                "Outbound suppression storage is temporarily unavailable."
            ) from cause

    async def is_suppressed(self, destination: str) -> bool:
        return await asyncio.to_thread(self._is_suppressed_sync, destination)

    async def suppress(self, destination: str, reason: str) -> None:
        await asyncio.to_thread(self._suppress_sync, destination, reason)


def parse_outbound_metadata(
    raw_metadata: str,
    signing_secret: str,
    *,
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
) -> OutboundCallContext | None:
    """Return None for inbound metadata; reject malformed outbound metadata."""

    try:
        envelope = json.loads(raw_metadata or "{}")
    except json.JSONDecodeError:
        return None
    if not isinstance(envelope, dict) or envelope.get("kind") != "v-health-outbound-v1":
        return None
    encoded = envelope.get("payload")
    signature = envelope.get("signature")
    if not isinstance(encoded, str) or not isinstance(signature, str):
        raise OutboundCallError("Outbound dispatch metadata is incomplete.")
    expected = _base64url(
        hmac.new(signing_secret.encode(), encoded.encode(), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(signature, expected):
        raise OutboundCallError("Outbound dispatch metadata signature is invalid.")
    try:
        payload = json.loads(_decode_base64url(encoded))
        call_id = str(UUID(str(payload["call_id"])))
        destination_kind = str(payload["destination_kind"])
        parsed_kind, destination = validate_outbound_destination(payload["destination"])
        purpose = str(payload["purpose"])
        language = str(payload["language"])
        attempt = int(payload["attempt"])
        authorized_at = _parse_time(payload["authorized_at"])
        expires_at = datetime.fromtimestamp(int(payload["expires_at"]), timezone.utc)
    except (KeyError, TypeError, ValueError, json.JSONDecodeError) as cause:
        raise OutboundCallError("Outbound dispatch metadata is invalid.") from cause
    current = now()
    if (
        purpose not in _PURPOSES
        or language not in _LANGUAGES
        or destination_kind not in {"phone", "sip"}
        or destination_kind != parsed_kind
        or attempt not in {1, 2}
    ):
        raise OutboundCallError("Outbound dispatch values are not supported.")
    if authorized_at > current + timedelta(seconds=60) or expires_at <= current:
        raise OutboundCallError("Outbound dispatch authorization has expired.")
    return OutboundCallContext(
        call_id=call_id,
        destination=destination,
        destination_kind=cast(OutboundDestinationKind, destination_kind),
        purpose=cast(OutboundPurpose, purpose),
        language=cast(OutboundLanguage, language),
        attempt=attempt,
        authorized_at=authorized_at,
        expires_at=expires_at,
    )


def opening_script(context: OutboundCallContext) -> str:
    purpose = {
        "english": {
            "medication-reminder": "the medication reminder you requested",
            "vaccination-reminder": "the vaccination reminder you requested",
            "triage-follow-up": "the health follow-up you requested",
        },
        "hindi": {
            "medication-reminder": "आपके द्वारा चुने गए दवा रिमाइंडर",
            "vaccination-reminder": "आपके द्वारा चुने गए टीकाकरण रिमाइंडर",
            "triage-follow-up": "आपके द्वारा चुने गए स्वास्थ्य फ़ॉलो-अप",
        },
        "hinglish": {
            "medication-reminder": "आपके चुने हुए medication reminder",
            "vaccination-reminder": "आपके चुने हुए vaccination reminder",
            "triage-follow-up": "आपके चुने हुए health follow-up",
        },
    }[context.language][context.purpose]
    if context.language == "english":
        return (
            "Hello, this is V, the health information companion from V Health. "
            f"I'm calling about {purpose}; say stop at any time and I won't call again. "
            "Is now a good time for a brief conversation?"
        )
    if context.language == "hindi":
        return (
            "नमस्ते, मैं V हूँ, V Health की स्वास्थ्य जानकारी सहायक। "
            f"मैं {purpose} के लिए कॉल कर रही हूँ; कभी भी रुकिए कहें और दोबारा कॉल नहीं आएगा। "
            "क्या अभी थोड़ी बात करने का सही समय है?"
        )
    return (
        "नमस्ते, मैं V हूँ, V Health की health information companion। "
        f"मैं {purpose} के लिए call कर रही हूँ; कभी भी रुकिए कहें और दोबारा call नहीं आएगा। "
        "क्या अभी brief conversation का सही time है?"
    )


def voicemail_script(context: OutboundCallContext) -> str:
    if context.language == "english":
        return (
            "Hello, this is V from V Health about a health reminder you requested. "
            "No private health details are in this message, and we will not retry today."
        )
    if context.language == "hindi":
        return (
            "नमस्ते, यह V Health से V है, आपके चुने हुए स्वास्थ्य रिमाइंडर के बारे में। "
            "इस संदेश में कोई निजी स्वास्थ्य जानकारी नहीं है और आज दोबारा कॉल नहीं आएगा।"
        )
    return (
        "नमस्ते, यह V Health से V है, आपके चुने हुए health reminder के बारे में। "
        "इस message में कोई private health detail नहीं है और आज दोबारा call नहीं आएगा।"
    )


def opt_out_confirmation(language: OutboundLanguage) -> str:
    if language == "english":
        return "Understood. I have stopped future outbound calls to this number. Goodbye."
    if language == "hindi":
        return "समझ गई। इस नंबर पर आगे की सभी कॉल रोक दी गई हैं। नमस्ते।"
    return "समझ गई। इस number पर future outbound calls रोक दी गई हैं। नमस्ते।"


def wrong_person_confirmation(language: OutboundLanguage) -> str:
    if language == "english":
        return "Thank you for telling me. I will stop this call and suppress this number. Goodbye."
    if language == "hindi":
        return "बताने के लिए धन्यवाद। मैं यह कॉल रोक रही हूँ और इस नंबर पर आगे कॉल नहीं आएगा। नमस्ते।"
    return "बताने के लिए धन्यवाद। मैं यह call रोक रही हूँ और इस number पर future call नहीं आएगा। नमस्ते।"


def is_opt_out_request(text: str) -> bool:
    normalized = " ".join(text.casefold().split())
    if normalized in {
        "stop",
        "please stop",
        "रुकिए",
        "बस",
        "कॉल बंद करो",
        "call band karo",
    }:
        return True
    return any(
        phrase in normalized
        for phrase in (
            "stop calling",
            "do not call",
            "don't call",
            "remove my number",
            "opt out",
            "रुकिए",
            "कॉल मत करो",
            "दोबारा कॉल मत",
            "call mat karo",
            "dobara call mat",
        )
    )


def is_wrong_person(text: str) -> bool:
    normalized = " ".join(text.casefold().split())
    return any(
        phrase in normalized
        for phrase in (
            "wrong person",
            "not the person",
            "you have the wrong number",
            "गलत नंबर",
            "गलत व्यक्ति",
            "wrong number",
        )
    )


def classify_sip_outcome(status_code: int | None, status: str = "") -> CallOutcome:
    normalized = status.casefold()
    if status_code == 486 or "busy" in normalized:
        return CallOutcome("busy", True, 30 * 60, 2)
    if status_code in {408, 480, 487} or "no answer" in normalized:
        return CallOutcome("no-answer", True, 4 * 60 * 60, 2)
    return CallOutcome("failed", False, None, 1)


def classify_amd_outcome(category: str) -> CallOutcome:
    normalized = category.casefold()
    if normalized == "machine-vm":
        return CallOutcome("voicemail", False, None, 1)
    if normalized == "machine-unavailable":
        return CallOutcome("mailbox-unavailable", True, 4 * 60 * 60, 2)
    if normalized in {"human", "uncertain"}:
        return CallOutcome("answered", False, None, 1)
    return CallOutcome("failed", False, None, 1)


def classify_disconnect_outcome(elapsed_seconds: float) -> CallOutcome:
    if elapsed_seconds < 10:
        return CallOutcome("immediate-hangup", False, None, 1)
    return CallOutcome("answered", False, None, 1)


def validate_outbound_destination(
    value: object,
) -> tuple[OutboundDestinationKind, str]:
    destination = str(value).strip()
    if _E164.fullmatch(destination) and not _CONTROL.search(destination):
        return "phone", destination
    sip_match = _LINPHONE_SIP.fullmatch(destination)
    if sip_match and not _CONTROL.search(destination):
        return "sip", f"sip:{sip_match.group(1).lower()}@sip.linphone.org"
    raise OutboundCallError("Outbound destination must be E.164 or a sip.linphone.org SIP address.")


def build_outbound_dial_plan(context: OutboundCallContext) -> OutboundDialPlan:
    """Resolve provider configuration without exposing credentials to metadata or logs."""

    parsed_kind, canonical = validate_outbound_destination(context.destination)
    if parsed_kind != context.destination_kind or canonical != context.destination:
        raise OutboundCallError("The outbound destination context is inconsistent.")
    trunk_id = os.getenv("LIVEKIT_SIP_OUTBOUND_TRUNK_ID", "").strip()
    if not trunk_id.startswith("ST_"):
        raise OutboundCallError("The stored outbound trunk is unavailable.")
    if context.destination_kind == "phone":
        return OutboundDialPlan(
            trunk_id=trunk_id,
            sip_call_to=context.destination,
        )

    sip_match = _LINPHONE_SIP.fullmatch(context.destination)
    if sip_match is None:
        raise OutboundCallError("The Linphone destination is invalid.")
    return OutboundDialPlan(
        trunk_id=trunk_id,
        sip_call_to=sip_match.group(1).lower(),
    )


def _parse_time(value: object) -> datetime:
    parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("timezone is required")
    return parsed.astimezone(timezone.utc)


def _base64url(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def _decode_base64url(value: str) -> str:
    padded = value + "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(padded.encode()).decode("utf-8")
