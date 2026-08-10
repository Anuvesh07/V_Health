"""Deterministic consent staging for caller-memory updates."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

from memory import CallerMemory, MemoryConflictError, MemoryProposal, MemoryStore, utc_now

ConsentDecision = Literal["affirmative", "negative", "unclear"]
MemoryStatus = Literal[
    "checking",
    "new",
    "recognized",
    "consent-pending",
    "saved",
    "forgotten",
    "unavailable",
]


class SpeechResult(Protocol):
    @property
    def interrupted(self) -> bool: ...

    def exception(self) -> BaseException | None: ...


def disclosure_was_heard(speech: SpeechResult) -> bool:
    """Arm consent only after uninterrupted, error-free audio completion."""

    return not speech.interrupted and speech.exception() is None

_NEGATIVE = re.compile(
    r"\b(?:no|nope|don't|do not|not now|never|deny|decline|nah|nahi|nahin|mat|"
    r"na|mana|rehne do)\b|(?:नहीं|नही|ना|मत|मना|रहने दो)",
    re.IGNORECASE,
)
_AFFIRMATIVE = re.compile(
    r"(?:yes|yes please|yes please do|yes i agree|yes i consent|"
    r"yes i consent please remember that|yeah|yep|sure|okay|ok|please do|"
    r"go ahead|i agree|i consent|"
    r"haan|han|haan bilkul|han bilkul|bilkul|"
    r"theek hai|thik hai|yaad rakho|haan yaad rakho|"
    r"हाँ|हां|हाँ कृपया|हां कृपया|जी हाँ|ठीक है|बिल्कुल|याद रखो|हाँ याद रखो)",
    re.IGNORECASE,
)
_QUALIFIED = re.compile(
    r"\b(?:but|except|instead|change|different|lekin|magar)\b|(?:लेकिन|मगर|बदल)",
    re.IGNORECASE,
)
_PUNCTUATION = re.compile(r"[^\w\u0900-\u097f]+", re.UNICODE)


def classify_consent(text: str) -> ConsentDecision:
    """Classify explicit consent conservatively across English and Hindi scripts."""

    normalized = " ".join(_PUNCTUATION.sub(" ", text.casefold()).split())
    if _NEGATIVE.search(normalized):
        return "negative"
    if _QUALIFIED.search(normalized):
        return "unclear"
    if _AFFIRMATIVE.fullmatch(normalized):
        return "affirmative"
    return "unclear"


@dataclass
class PendingProposal:
    proposal: MemoryProposal
    decision: ConsentDecision | None = None
    clarification_used: bool = False
    armed: bool = False


def consent_disclosure(proposal: MemoryProposal) -> str:
    """Return the canonical disclosure spoken before consent can be armed."""

    conditions = ", ".join(proposal.ongoing_conditions) or "none"
    facts = (
        f"name {proposal.name}; language {proposal.language_preference}; "
        f"age band {proposal.age_band}; ongoing conditions {conditions}; and previous care "
        f"level {proposal.previous_triage_outcome}"
    )
    if proposal.language_preference == "hindi":
        return (
            f"मैं ये बातें याद रखना चाहती हूँ: {facts}। यह आपकी आखिरी बातचीत के बाद "
            "90 दिनों तक इसी device पर रहेगा। क्या मैं इसे save करूँ? कृपया केवल हाँ या नहीं कहें।"
        )
    if proposal.language_preference == "hinglish":
        return (
            f"मैं ये details याद रखना चाहती हूँ: {facts}। ये आपकी आखिरी बातचीत के बाद "
            "90 दिनों तक इसी device पर रहेंगी। क्या मैं इन्हें save करूँ? कृपया केवल हाँ या नहीं कहें।"
        )
    return (
        f"I want to remember these details: {facts}. They stay on this device for 90 days "
        "after your last visit. May I save them? Please say only yes or no."
    )


class CallerMemorySession:
    """Session-local state machine; pending facts disappear with the call."""

    def __init__(
        self,
        *,
        subject_id: str,
        store: MemoryStore,
        publish_status: Callable[[MemoryStatus], Awaitable[None]],
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self.subject_id = subject_id
        self.store = store
        self.publish_status = publish_status
        self._clock = clock
        self.current: CallerMemory | None = None
        self.pending: PendingProposal | None = None
        self._operation_lock = asyncio.Lock()

    async def lookup(self) -> CallerMemory | None:
        async with self._operation_lock:
            await self.publish_status("checking")
            self.current = await self.store.lookup(self.subject_id)
            await self.publish_status("recognized" if self.current else "new")
            return self.current

    async def stage(self, proposal: MemoryProposal) -> None:
        async with self._operation_lock:
            staged_proposal = MemoryProposal(
                name=proposal.name,
                language_preference=proposal.language_preference,
                age_band=proposal.age_band,
                ongoing_conditions=proposal.ongoing_conditions,
                previous_triage_outcome=proposal.previous_triage_outcome,
                staged_at=self._clock(),
            )
            prepare = getattr(self.store, "prepare", None)
            if prepare is not None:
                staged_proposal = await prepare(self.subject_id, staged_proposal)
            self.pending = PendingProposal(
                proposal=staged_proposal
            )

    async def arm_pending(self) -> bool:
        async with self._operation_lock:
            if self.pending is None:
                return False
            self.pending.armed = True
            await self.publish_status("consent-pending")
            return True

    async def cancel_pending(self) -> None:
        async with self._operation_lock:
            self.pending = None
            await self.publish_status("recognized" if self.current else "new")

    async def record_consent_turn(self, text: str) -> ConsentDecision | None:
        async with self._operation_lock:
            if self.pending is None or not self.pending.armed:
                return None
            decision = classify_consent(text)
            self.pending.decision = decision
            if decision == "negative":
                self.pending = None
            elif decision == "unclear":
                if self.pending.clarification_used:
                    self.pending = None
                else:
                    self.pending.clarification_used = True
            return decision

    async def commit(self) -> CallerMemory:
        async with self._operation_lock:
            if self.pending is None:
                raise PermissionError("No staged memory proposal exists.")
            if not self.pending.armed or self.pending.decision != "affirmative":
                raise PermissionError("Explicit permission is required before saving memory.")
            try:
                saved = await self.store.save(self.subject_id, self.pending.proposal)
            except MemoryConflictError:
                self.current = None
                self.pending = None
                await self.publish_status("forgotten")
                raise
            self.current = saved
            self.pending = None
            await self.publish_status("saved")
            return saved

    async def forget(self) -> bool:
        async with self._operation_lock:
            self.pending = None
            deleted = await self.store.forget(self.subject_id)
            self.current = None
            await self.publish_status("forgotten")
            return deleted
