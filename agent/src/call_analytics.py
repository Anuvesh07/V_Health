"""Privacy-bounded call outcomes for the Day 8 analytics dashboard."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import os
import secrets
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Literal, Protocol

from policy import LanguageMode, detect_language_mode

logger = logging.getLogger("v-health.analytics")

CallChannel = Literal["browser", "sip"]
CallOutcome = Literal["successful", "failed"]
SuccessReason = Literal["safe-guidance", "live-care-lookup", "human-help"]
FailureType = Literal[
    "no-response",
    "incomplete",
    "provider-error",
    "tool-error",
    "no-answer",
    "busy",
    "voicemail",
    "immediate-hangup",
    "setup-error",
    "opt-out",
    "wrong-person",
]

_SUCCESS_PRIORITY: dict[SuccessReason, int] = {
    "safe-guidance": 1,
    "live-care-lookup": 2,
    "human-help": 3,
}
_TERMINAL_FAILURES: set[FailureType] = {
    "provider-error",
    "no-answer",
    "busy",
    "voicemail",
    "immediate-hangup",
    "setup-error",
    "opt-out",
    "wrong-person",
}


class CallAnalyticsUnavailableError(RuntimeError):
    """Raised when a call outcome cannot be persisted durably."""


@dataclass(frozen=True)
class CallAnalyticsRecord:
    call_id: str
    channel: CallChannel
    outcome: CallOutcome
    success_reason: SuccessReason | None
    failure_type: FailureType | None
    language: LanguageMode
    user_turn_count: int
    started_at: datetime
    ended_at: datetime
    duration_seconds: int


class CallAnalyticsStore(Protocol):
    async def record(self, record: CallAnalyticsRecord) -> None: ...


class MongoCallAnalyticsStore:
    """MongoDB ledger that stores operational outcomes and no conversation content."""

    def __init__(
        self,
        uri: str,
        identity_secret: str,
        *,
        database_name: str = "v_health",
        collection_name: str = "call_analytics",
        client_factory: Callable[..., Any] | None = None,
    ) -> None:
        if not uri.strip() or len(identity_secret) < 16:
            raise CallAnalyticsUnavailableError("Call analytics configuration is incomplete.")
        self._secret = identity_secret.encode("utf-8")
        self._uri = uri
        self._database_name = database_name
        self._collection_name = collection_name
        self._client_factory = client_factory
        self._client: Any | None = None
        self._collection: Any | None = None
        self._indexes_ready = False

    @classmethod
    def from_environment(cls) -> MongoCallAnalyticsStore:
        secret = (
            os.getenv("CALL_ANALYTICS_IDENTITY_KEY")
            or os.getenv("HUMAN_HELP_DEDUPE_KEY")
            or os.getenv("MEMORY_ENCRYPTION_KEY")
            or os.getenv("LIVEKIT_API_SECRET", "")
        )
        return cls(
            os.getenv("MONGODB_URI", ""),
            secret,
            database_name=os.getenv("MONGODB_DATABASE", "v_health"),
            collection_name=os.getenv("MONGODB_CALL_ANALYTICS_COLLECTION", "call_analytics"),
        )

    def _record_key(self, call_id: str) -> str:
        return hmac.new(self._secret, call_id.encode("utf-8"), hashlib.sha256).hexdigest()

    def _ensure_collection(self) -> Any:
        if self._collection is not None:
            return self._collection
        client_factory = self._client_factory
        if client_factory is None:
            from pymongo import MongoClient

            client_factory = MongoClient
        self._client = client_factory(
            self._uri,
            serverSelectionTimeoutMS=8_000,
            connectTimeoutMS=8_000,
            tz_aware=True,
        )
        self._collection = self._client[self._database_name][self._collection_name]
        return self._collection

    def _ensure_indexes(self) -> None:
        if self._indexes_ready:
            return
        collection = self._ensure_collection()
        collection.create_index([("ended_at", -1)])
        collection.create_index([("outcome", 1), ("ended_at", -1)])
        collection.create_index([("channel", 1), ("ended_at", -1)])
        self._indexes_ready = True

    def _record_sync(self, record: CallAnalyticsRecord) -> None:
        try:
            self._ensure_indexes()
            document = asdict(record)
            document.pop("call_id")
            document["public_id"] = f"VC-{secrets.token_hex(4).upper()}"
            self._ensure_collection().update_one(
                {"_id": self._record_key(record.call_id)},
                {"$setOnInsert": document},
                upsert=True,
            )
        except Exception as cause:
            raise CallAnalyticsUnavailableError(
                "Call outcome storage is temporarily unavailable."
            ) from cause

    async def record(self, record: CallAnalyticsRecord) -> None:
        await asyncio.to_thread(self._record_sync, record)


class CallAnalyticsSession:
    """Accumulates non-content outcome signals and writes exactly once at shutdown."""

    def __init__(
        self,
        *,
        call_id: str,
        channel: CallChannel,
        store: CallAnalyticsStore | None,
        store_factory: Callable[[], CallAnalyticsStore] | None = None,
        clock: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        self.call_id = call_id
        self.channel = channel
        self._store = store
        self._store_factory = store_factory
        self._clock = clock
        self._monotonic = monotonic
        self._started_at = clock()
        self._started_monotonic = monotonic()
        self._language: LanguageMode = "unclear"
        self._user_turn_count = 0
        self._responded_turn_count = 0
        self._eligible_turn_count = 0
        self._current_response_candidate: int | None = None
        self._success_reason: SuccessReason | None = None
        self._failure_type: FailureType | None = None
        self._committed = False
        self._commit_lock = asyncio.Lock()

    def observe_user_turn(self, text: str, *, guidance_eligible: bool = False) -> None:
        self._user_turn_count += 1
        if guidance_eligible:
            self._eligible_turn_count = self._user_turn_count
            self._current_response_candidate = self._user_turn_count
        else:
            self._current_response_candidate = None
        detected = detect_language_mode(text)
        if detected != "unclear":
            self._language = detected

    def response_candidate(self) -> int:
        """Capture which eligible turn a newly-created speech may answer."""

        return self._current_response_candidate

    def mark_response_completed(self, candidate_turn: int | None) -> None:
        completed_turn = candidate_turn
        if completed_turn is None:
            return
        if completed_turn <= self._responded_turn_count:
            return
        self._responded_turn_count = completed_turn
        self.mark_success("safe-guidance")

    def mark_response_playout(
        self,
        candidate_turn: int | None,
        *,
        interrupted: bool,
        exception: BaseException | None,
    ) -> None:
        """Count only a fully played, error-free answer to an eligible care turn."""

        if interrupted or exception is not None:
            return
        self.mark_response_completed(candidate_turn)

    def mark_success(self, reason: SuccessReason) -> None:
        if self._failure_type in _TERMINAL_FAILURES:
            return
        current = self._success_reason
        if current is None or _SUCCESS_PRIORITY[reason] > _SUCCESS_PRIORITY[current]:
            self._success_reason = reason

    def mark_failure(self, failure_type: FailureType) -> None:
        self._failure_type = failure_type

    def _record(self) -> CallAnalyticsRecord:
        ended_at = self._clock()
        duration = max(0, round(self._monotonic() - self._started_monotonic))
        success = self._success_reason is not None
        failure_type = None if success else self._failure_type
        if not success and failure_type is None:
            failure_type = "no-response" if self._user_turn_count == 0 else "incomplete"
        return CallAnalyticsRecord(
            call_id=self.call_id,
            channel=self.channel,
            outcome="successful" if success else "failed",
            success_reason=self._success_reason,
            failure_type=failure_type,
            language=self._language,
            user_turn_count=self._user_turn_count,
            started_at=self._started_at,
            ended_at=ended_at,
            duration_seconds=duration,
        )

    async def finalize(self, _shutdown_reason: str = "") -> None:
        async with self._commit_lock:
            if self._committed:
                return
            store = self._store
            if store is None and self._store_factory is not None:
                try:
                    store = self._store_factory()
                except CallAnalyticsUnavailableError:
                    logger.warning("call analytics store unavailable at shutdown")
                    return
            if store is None:
                logger.warning("call outcome not recorded because analytics storage is unavailable")
                return
            try:
                await store.record(self._record())
            except CallAnalyticsUnavailableError:
                logger.error("call outcome could not be recorded")
                return
            self._committed = True
