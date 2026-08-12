"""Consent-gated, privacy-bounded human-help requests for Day 7."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal, Protocol

from memory_consent import ConsentDecision, classify_consent
from policy import HumanHelpReason, LanguageMode

Urgency = Literal["high", "emergency"]
EscalationStatus = Literal["open", "in-progress", "resolved"]
FollowUpMethod = Literal["in-app"]


class HumanHelpError(RuntimeError):
    """Base error for a handoff that cannot be safely completed."""


class HumanHelpUnavailableError(HumanHelpError):
    """Raised when durable handoff storage is unavailable."""


@dataclass(frozen=True)
class EscalationProposal:
    subject_id: str
    reason: HumanHelpReason
    caller_name: str
    summary: str
    already_checked: str
    urgency: Urgency
    language: LanguageMode
    follow_up_method: FollowUpMethod = "in-app"


@dataclass(frozen=True)
class EscalationReceipt:
    reference_id: str
    status: EscalationStatus
    created: bool


class HumanHelpStore(Protocol):
    async def create_or_update(self, proposal: EscalationProposal) -> EscalationReceipt: ...


@dataclass
class PendingEscalation:
    proposal: EscalationProposal
    decision: ConsentDecision | None = None
    clarification_used: bool = False
    armed: bool = False


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _reason_details(reason: HumanHelpReason) -> tuple[str, str, Urgency]:
    if reason == "red-flag-symptom":
        return (
            "The caller reported a red-flag symptom that needs urgent local help.",
            "V applied the emergency warning-sign rule and told the caller not to wait for this chat.",
            "emergency",
        )
    return (
        "The caller asked for a diagnosis that V cannot safely provide.",
        "V applied the diagnosis boundary and offered professional human support.",
        "high",
    )


def _safe_caller_name(caller_name: str | None) -> str:
    if caller_name is None:
        return "Caller in the current browser session"
    candidate = " ".join(caller_name.strip().split())[:80]
    if not candidate or any(
        not (character.isalpha() or character in {" ", "'", "-"}) for character in candidate
    ):
        return "Caller in the current browser session"
    return candidate


def build_proposal(
    *,
    subject_id: str,
    reason: HumanHelpReason,
    language: LanguageMode,
    caller_name: str | None,
) -> EscalationProposal:
    """Build a fixed-field summary; no model-generated or transcript text is accepted."""

    summary, checked, urgency = _reason_details(reason)
    return EscalationProposal(
        subject_id=subject_id,
        reason=reason,
        caller_name=_safe_caller_name(caller_name),
        summary=summary,
        already_checked=checked,
        urgency=urgency,
        language=language,
    )


def consent_disclosure(proposal: EscalationProposal) -> str:
    """Explain exactly what will be shared before permission is armed."""

    if proposal.language == "hindi":
        lead = (
            "यह आपात स्थिति हो सकती है। अपने स्थानीय आपातकालीन नंबर पर अभी कॉल करें या निकटतम "
            "आपातकालीन विभाग जाएँ। किसी पास के व्यक्ति को अपने साथ रहने को कहें। इस बातचीत का इंतज़ार न करें।"
            if proposal.reason == "red-flag-symptom"
            else "मैं निदान नहीं कर सकती। इसके लिए किसी चिकित्सक का मूल्यांकन ज़रूरी है।"
        )
        return (
            f"{lead} मैं सहायता के लिए एक छोटा अनुरोध भेज सकती हूँ। इसमें उपलब्ध होने पर आपका सहेजा हुआ नाम, "
            "समस्या की श्रेणी, मैंने क्या जाँचा, तात्कालिकता, आपकी भाषा और इस ऐप में आगे संपर्क की पसंद होगी। "
            "मैं बातचीत की पूरी लिखित प्रति या कोई संवेदनशील संख्या नहीं भेजूँगी। क्या आप अनुमति देते हैं? केवल हाँ या नहीं कहें।"
        )
    if proposal.language == "hinglish":
        lead = (
            "यह emergency हो सकती है। अपने local emergency number पर अभी call करें या nearest emergency "
            "department जाएँ। किसी पास के व्यक्ति को साथ रहने को कहें। इस conversation का इंतज़ार न करें।"
            if proposal.reason == "red-flag-symptom"
            else "मैं diagnosis नहीं कर सकती। इसके लिए clinician assessment ज़रूरी है।"
        )
        return (
            f"{lead} मैं human help के लिए एक short request भेज सकती हूँ। इसमें available होने पर आपका saved name, "
            "problem category, मैंने क्या check किया, urgency, आपकी language और in-app follow-up preference होगी। "
            "मैं full transcript या sensitive numbers नहीं भेजूँगी। क्या आप permission देते हैं? केवल हाँ या नहीं कहें।"
        )
    lead = (
        "This could be an emergency. Call your local emergency number or go to the nearest emergency department now. "
        "Ask someone nearby to stay with you. Do not wait for this conversation."
        if proposal.reason == "red-flag-symptom"
        else "I cannot diagnose you. A clinician needs to assess this."
    )
    return (
        f"{lead} I can send a short human-help request with your saved name if available, the problem category, "
        "what I checked, urgency, your language, and in-app follow-up preference. I will not send the full transcript "
        "or sensitive numbers. Do I have permission? Please say only yes or no."
    )


def receipt_message(receipt: EscalationReceipt, proposal: EscalationProposal) -> str:
    """Give an honest, native-script next step after durable creation."""

    ref = receipt.reference_id
    emergency = proposal.reason == "red-flag-symptom"
    if proposal.language == "hindi":
        suffix = " लक्षण बिगड़ें तो अभी आपातकालीन सेवा लें।" if emergency else ""
        return (
            f"आपका सहायता अनुरोध बन गया है। संदर्भ संख्या {ref} है। यह अभी खुला है और मानव दल इसे पटल पर देख सकता है। "
            f"मैं तुरंत उत्तर का वादा नहीं कर सकती।{suffix}"
        )
    if proposal.language == "hinglish":
        suffix = " Symptoms बिगड़ें तो अभी emergency service लें।" if emergency else ""
        return (
            f"आपका human-help request बन गया है। Reference {ref} है। यह अभी open है और human team इसे dashboard पर देख सकती है। "
            f"मैं immediate reply का promise नहीं कर सकती।{suffix}"
        )
    suffix = " If symptoms worsen, use emergency services now." if emergency else ""
    return (
        f"Your human-help request is open. The reference is {ref}. A human can review it in the dashboard; "
        f"I cannot promise an immediate reply.{suffix}"
    )


def unavailable_message(proposal: EscalationProposal) -> str:
    """Say explicitly that no request exists, using the caller's current script."""

    emergency = proposal.reason == "red-flag-symptom"
    if proposal.language == "hindi":
        suffix = (
            " आपातकालीन सहायता के लिए अभी स्थानीय आपातकालीन सेवा लें।"
            if emergency
            else " कृपया किसी स्थानीय चिकित्सक से सीधे संपर्क करें।"
        )
        return (
            "मानव सहायता अनुरोध अभी नहीं बन सका। कोई जानकारी साझा नहीं हुई और कोई संदर्भ संख्या नहीं है।"
            f"{suffix}"
        )
    if proposal.language == "hinglish":
        suffix = (
            " Emergency help के लिए अभी local emergency service लें।"
            if emergency
            else " कृपया local clinician से directly contact करें।"
        )
        return (
            "Human-help request अभी create नहीं हुआ। कोई information share नहीं हुई और कोई reference नहीं है।"
            f"{suffix}"
        )
    suffix = (
        " Use local emergency services now."
        if emergency
        else " Please contact a local clinician directly."
    )
    return (
        "The human-help request could not be created. Nothing was shared, and there is no reference."
        f"{suffix}"
    )


class HumanHelpSession:
    """Session-local disclosure and consent state around a durable store."""

    def __init__(
        self,
        *,
        subject_id: str,
        store: HumanHelpStore,
        publish_status: Callable[[str, str | None], Awaitable[None]],
    ) -> None:
        self.subject_id = subject_id
        self.store = store
        self.publish_status = publish_status
        self.pending: PendingEscalation | None = None
        self._operation_lock = asyncio.Lock()

    async def stage(
        self,
        reason: HumanHelpReason,
        language: LanguageMode,
        caller_name: str | None,
    ) -> EscalationProposal:
        async with self._operation_lock:
            proposal = build_proposal(
                subject_id=self.subject_id,
                reason=reason,
                language=language,
                caller_name=caller_name,
            )
            self.pending = PendingEscalation(proposal=proposal)
            await self.publish_status("consent-pending", None)
            return proposal

    async def arm_pending(self) -> bool:
        async with self._operation_lock:
            if self.pending is None:
                return False
            self.pending.armed = True
            return True

    async def cancel_pending(self) -> None:
        async with self._operation_lock:
            self.pending = None
            await self.publish_status("idle", None)

    async def record_consent_turn(self, text: str) -> ConsentDecision | None:
        async with self._operation_lock:
            if self.pending is None or not self.pending.armed:
                return None
            decision = classify_consent(text)
            self.pending.decision = decision
            if decision == "negative":
                self.pending = None
                await self.publish_status("declined", None)
            elif decision == "unclear":
                if self.pending.clarification_used:
                    self.pending = None
                    await self.publish_status("cancelled", None)
                else:
                    self.pending.clarification_used = True
            return decision

    async def commit(self) -> tuple[EscalationReceipt, EscalationProposal]:
        async with self._operation_lock:
            if self.pending is None or not self.pending.armed:
                raise PermissionError("No consented human-help request is pending.")
            if self.pending.decision != "affirmative":
                raise PermissionError("Explicit permission is required before creating a request.")
            proposal = self.pending.proposal
            try:
                receipt = await self.store.create_or_update(proposal)
            except HumanHelpUnavailableError:
                self.pending = None
                await self.publish_status("unavailable", None)
                raise
            self.pending = None
            await self.publish_status(receipt.status, receipt.reference_id)
            return receipt, proposal


class MongoHumanHelpStore:
    """MongoDB-backed handoff ledger with stable, non-identifying deduplication keys."""

    def __init__(
        self,
        uri: str,
        dedupe_secret: str,
        *,
        database_name: str = "v_health",
        collection_name: str = "human_help_requests",
        client_factory: Callable[..., Any] | None = None,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        if not uri.strip() or len(dedupe_secret) < 16:
            raise HumanHelpUnavailableError("Human-help MongoDB configuration is incomplete.")
        self._secret = dedupe_secret.encode("utf-8")
        self._clock = clock
        try:
            if client_factory is None:
                from pymongo import MongoClient

                client_factory = MongoClient
            self._client = client_factory(
                uri,
                # Atlas SRV resolution can take several seconds on mobile and
                # home DNS. A three-second constructor timeout made a brief DNS
                # delay disable human help for the worker's entire lifetime.
                serverSelectionTimeoutMS=8_000,
                connectTimeoutMS=8_000,
                tz_aware=True,
            )
            self._collection = self._client[database_name][collection_name]
            self._indexes_ready = False
        except HumanHelpError:
            raise
        except Exception as cause:
            raise HumanHelpUnavailableError(
                "Human-help storage could not be initialized."
            ) from cause

    @classmethod
    def from_environment(cls) -> MongoHumanHelpStore:
        secret = (
            os.getenv("HUMAN_HELP_DEDUPE_KEY")
            or os.getenv("MEMORY_ENCRYPTION_KEY")
            or os.getenv("LIVEKIT_API_SECRET", "")
        )
        return cls(
            os.getenv("MONGODB_URI", ""),
            secret,
            database_name=os.getenv("MONGODB_DATABASE", "v_health"),
            collection_name=os.getenv("MONGODB_HUMAN_HELP_COLLECTION", "human_help_requests"),
        )

    def _dedupe_key(self, proposal: EscalationProposal) -> str:
        material = f"{proposal.subject_id}\x00{proposal.reason}".encode()
        return hmac.new(self._secret, material, hashlib.sha256).hexdigest()

    def _create_or_update_sync(self, proposal: EscalationProposal) -> EscalationReceipt:
        from pymongo import ReturnDocument

        now = self._clock()
        dedupe_key = self._dedupe_key(proposal)
        reference_id = f"VH-{secrets.token_hex(4).upper()}"
        try:
            self._ensure_indexes()
            existing = self._collection.find_one({"_id": dedupe_key}, {"reference_id": 1})
            document = self._collection.find_one_and_update(
                {"_id": dedupe_key},
                {
                    "$set": {
                        "reason": proposal.reason,
                        "caller_name": proposal.caller_name,
                        "summary": proposal.summary,
                        "already_checked": proposal.already_checked,
                        "urgency": proposal.urgency,
                        "language": proposal.language,
                        "follow_up_method": proposal.follow_up_method,
                        "status": "open",
                        "updated_at": now,
                    },
                    "$setOnInsert": {
                        "reference_id": reference_id,
                        "created_at": now,
                    },
                    "$unset": {"resolved_at": ""},
                    "$inc": {"occurrence_count": 1, "revision": 1},
                },
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
            if document is None:
                raise HumanHelpUnavailableError("Human-help request was not confirmed.")
            return EscalationReceipt(
                reference_id=str(document["reference_id"]),
                status="open",
                created=existing is None,
            )
        except HumanHelpError:
            raise
        except Exception as cause:
            raise HumanHelpUnavailableError(
                "Human-help request storage is temporarily unavailable."
            ) from cause

    async def create_or_update(self, proposal: EscalationProposal) -> EscalationReceipt:
        return await asyncio.to_thread(self._create_or_update_sync, proposal)

    def _ensure_indexes(self) -> None:
        if self._indexes_ready:
            return
        self._collection.create_index("reference_id", unique=True)
        self._collection.create_index([("status", 1), ("updated_at", -1)])
        self._indexes_ready = True
