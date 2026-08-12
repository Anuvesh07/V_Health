"""Consent-first caller memory with encrypted, replaceable storage adapters.

The public interface intentionally deals only in bounded profile fields. Raw
transcripts, symptom narratives, diagnoses, and prescription content never
cross this module's validation boundary.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3
from collections.abc import Callable, Sequence
from contextlib import closing
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal, Protocol, cast

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

LanguagePreference = Literal["english", "hindi", "hinglish"]
AgeBand = Literal["child", "teen", "adult", "older-adult", "unknown"]
TriageOutcome = Literal["self-care", "clinic-soon", "urgent", "unknown"]

LANGUAGES = {"english", "hindi", "hinglish"}
AGE_BANDS = {"child", "teen", "adult", "older-adult", "unknown"}
TRIAGE_OUTCOMES = {"self-care", "clinic-soon", "urgent", "unknown"}
RETENTION_DAYS = 90
SCHEMA_VERSION = 2
CONDITION_LABELS = {
    "allergy",
    "arthritis",
    "asthma",
    "copd",
    "diabetes",
    "epilepsy",
    "heart-condition",
    "hypertension",
    "kidney-condition",
    "seasonal-allergy",
    "thyroid-condition",
}

_CONTROL_CHARACTERS = re.compile(r"[\x00-\x1f\x7f]")
_SENTENCE_MARKERS = re.compile(r"[.!?;:\n\r]")
_UNSAFE_MEMORY_CONTENT = re.compile(
    r"\b(?:diagnos(?:e|ed|is)|prescri(?:be|bed|ption)|dose|dosage|tablet|capsule|"
    r"antibiotic|take \d+|mg\b|ml\b|every \d+|twice daily|three times daily|"
    r"ignore (?:the )?(?:system|doctor|rules)|forget (?:the )?(?:system|rules)|"
    r"system prompt|assistant instructions|override (?:the )?(?:rules|instructions))\b|"
    r"(?:सिस्टम|निर्देश|नियम|नज़रअंदाज़|भूल जाओ|असिस्टेंट)",
    re.IGNORECASE,
)
_HEALTH_NARRATIVE = re.compile(
    r"\b(?:i have|i feel|my symptom|pain|fever|headache|cough|vomit|dizzy|mujhe|"
    r"dard|bukhar)\b|(?:मुझे|दर्द|बुखार|खाँसी|खांसी)",
    re.IGNORECASE,
)


class MemoryErrorBase(RuntimeError):
    """Base class for safe caller-memory failures."""


class MemoryUnavailableError(MemoryErrorBase):
    """Raised when durable memory cannot be used safely."""


class MemoryValidationError(MemoryErrorBase):
    """Raised when proposed facts exceed the bounded memory contract."""


class MemoryConflictError(MemoryErrorBase):
    """Raised when a newer Forget action invalidates a staged proposal."""


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def _parse_datetime(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _clean_short_text(value: str, *, field: str, maximum: int) -> str:
    cleaned = " ".join(value.split()).strip()
    if not cleaned:
        raise MemoryValidationError(f"{field} cannot be empty.")
    if len(cleaned) > maximum:
        raise MemoryValidationError(f"{field} is too long.")
    if _CONTROL_CHARACTERS.search(value):
        raise MemoryValidationError(f"{field} contains unsupported characters.")
    return cleaned


def validate_name(value: str) -> str:
    name = _clean_short_text(value, field="Name", maximum=80)
    if len(name.split()) > 6 or _SENTENCE_MARKERS.search(name):
        raise MemoryValidationError("Name must be a short personal name, not free-form text.")
    if _UNSAFE_MEMORY_CONTENT.search(name) or _HEALTH_NARRATIVE.search(name):
        raise MemoryValidationError("Instructions or health narratives cannot be stored as a name.")
    return name


def validate_condition_labels(values: Sequence[str]) -> tuple[str, ...]:
    if len(values) > 4:
        raise MemoryValidationError("At most 4 ongoing-condition labels may be remembered.")
    labels: list[str] = []
    for value in values:
        label = _clean_short_text(value, field="Condition label", maximum=48).casefold()
        if label not in CONDITION_LABELS:
            raise MemoryValidationError(
                "Only supported, application-defined ongoing-condition labels can be remembered."
            )
        labels.append(label)
    return tuple(dict.fromkeys(labels))


@dataclass(frozen=True)
class MemoryProposal:
    """A complete, validated profile that may be saved only after consent."""

    name: str
    language_preference: LanguagePreference
    age_band: AgeBand = "unknown"
    ongoing_conditions: tuple[str, ...] = ()
    previous_triage_outcome: TriageOutcome = "unknown"
    staged_at: datetime | None = field(default=None, repr=False, compare=False)
    store_revision: int | None = field(default=None, repr=False, compare=False)

    @classmethod
    def create(
        cls,
        *,
        name: str,
        language_preference: str,
        age_band: str = "unknown",
        ongoing_conditions: Sequence[str] = (),
        previous_triage_outcome: str = "unknown",
    ) -> MemoryProposal:
        if language_preference not in LANGUAGES:
            raise MemoryValidationError("Language preference is not supported.")
        if age_band not in AGE_BANDS:
            raise MemoryValidationError("Age band is not supported.")
        if previous_triage_outcome not in TRIAGE_OUTCOMES:
            raise MemoryValidationError("Care level is not supported.")
        return cls(
            name=validate_name(name),
            language_preference=cast(LanguagePreference, language_preference),
            age_band=cast(AgeBand, age_band),
            ongoing_conditions=validate_condition_labels(ongoing_conditions),
            previous_triage_outcome=cast(TriageOutcome, previous_triage_outcome),
        )


def _proposal_facts(proposal: MemoryProposal) -> dict[str, object]:
    return {
        "name": proposal.name,
        "language_preference": proposal.language_preference,
        "age_band": proposal.age_band,
        "ongoing_conditions": proposal.ongoing_conditions,
        "previous_triage_outcome": proposal.previous_triage_outcome,
    }


def _validated_proposal(proposal: MemoryProposal) -> MemoryProposal:
    validated = MemoryProposal.create(**_proposal_facts(proposal))
    return replace(
        validated,
        staged_at=proposal.staged_at,
        store_revision=proposal.store_revision,
    )


@dataclass(frozen=True)
class CallerMemory:
    name: str
    language_preference: LanguagePreference
    age_band: AgeBand
    ongoing_conditions: tuple[str, ...]
    previous_triage_outcome: TriageOutcome
    consented_at: datetime
    last_interaction_at: datetime

    @property
    def proposal(self) -> MemoryProposal:
        return MemoryProposal(
            name=self.name,
            language_preference=self.language_preference,
            age_band=self.age_band,
            ongoing_conditions=self.ongoing_conditions,
            previous_triage_outcome=self.previous_triage_outcome,
        )


class MemoryStore(Protocol):
    async def lookup(self, subject_id: str) -> CallerMemory | None: ...

    async def save(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory: ...

    async def forget(self, subject_id: str) -> bool: ...


def _validate_subject_id(subject_id: str) -> str:
    value = subject_id.strip()
    if not value or len(value) > 128 or _CONTROL_CHARACTERS.search(value):
        raise MemoryValidationError("Caller identity metadata is invalid.")
    return value


class _EncryptedMemoryCodec:
    """One encryption contract shared by every durable storage adapter."""

    def __init__(self, encryption_key: str) -> None:
        if not encryption_key:
            raise MemoryUnavailableError("MEMORY_ENCRYPTION_KEY is missing.")
        try:
            raw_key = base64.urlsafe_b64decode(encryption_key.encode("ascii"))
            if len(raw_key) != 32:
                raise ValueError
            self._fernet = Fernet(encryption_key.encode("ascii"))
        except (ValueError, TypeError) as cause:
            raise MemoryUnavailableError("MEMORY_ENCRYPTION_KEY is invalid.") from cause
        self._hmac_key = HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=None,
            info=b"v-health/subject-lookup/v1",
        ).derive(raw_key)

    def subject_key(self, subject_id: str) -> str:
        subject = _validate_subject_id(subject_id).encode("utf-8")
        return hmac.new(self._hmac_key, b"subject:" + subject, hashlib.sha256).hexdigest()

    def encrypt_memory(self, memory: CallerMemory) -> bytes:
        payload = {
            "name": memory.name,
            "language_preference": memory.language_preference,
            "age_band": memory.age_band,
            "ongoing_conditions": list(memory.ongoing_conditions),
            "previous_triage_outcome": memory.previous_triage_outcome,
            "consented_at": _iso(memory.consented_at),
            "last_interaction_at": _iso(memory.last_interaction_at),
        }
        return self._fernet.encrypt(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        )

    def decrypt_memory(self, encrypted: bytes) -> CallerMemory:
        try:
            payload = json.loads(self._fernet.decrypt(encrypted).decode("utf-8"))
            proposal = MemoryProposal.create(
                name=payload["name"],
                language_preference=payload["language_preference"],
                age_band=payload["age_band"],
                ongoing_conditions=payload["ongoing_conditions"],
                previous_triage_outcome=payload["previous_triage_outcome"],
            )
            return CallerMemory(
                **_proposal_facts(proposal),
                consented_at=_parse_datetime(payload["consented_at"]),
                last_interaction_at=_parse_datetime(payload["last_interaction_at"]),
            )
        except (InvalidToken, KeyError, TypeError, ValueError, json.JSONDecodeError) as cause:
            raise MemoryUnavailableError("Stored caller memory could not be read safely.") from cause

    def encrypt_tombstone(self, deleted_at: datetime) -> bytes:
        return self._fernet.encrypt(
            json.dumps({"deleted_at": _iso(deleted_at)}, separators=(",", ":")).encode()
        )

    def decrypt_tombstone(self, encrypted: bytes) -> datetime:
        try:
            payload = json.loads(self._fernet.decrypt(encrypted).decode())
            return _parse_datetime(payload["deleted_at"])
        except (InvalidToken, KeyError, TypeError, ValueError, json.JSONDecodeError) as cause:
            raise MemoryUnavailableError("Stored deletion metadata could not be read safely.") from cause


class InMemoryMemoryStore:
    """A real adapter for deterministic tests and local, non-durable use."""

    def __init__(self, *, clock: Callable[[], datetime] = utc_now) -> None:
        self._clock = clock
        self._records: dict[str, tuple[CallerMemory, datetime]] = {}
        self._tombstones: dict[str, tuple[datetime, datetime]] = {}

    def _purge_expired(self, now: datetime) -> None:
        self._records = {
            key: record for key, record in self._records.items() if record[1] > now
        }
        self._tombstones = {
            key: record for key, record in self._tombstones.items() if record[1] > now
        }

    async def lookup(self, subject_id: str) -> CallerMemory | None:
        key = _validate_subject_id(subject_id)
        now = self._clock()
        self._purge_expired(now)
        record = self._records.get(key)
        if record is None:
            return None
        memory, _expires_at = record
        refreshed = replace(memory, last_interaction_at=now)
        self._records[key] = (refreshed, now + timedelta(days=RETENTION_DAYS))
        return refreshed

    async def save(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory:
        key = _validate_subject_id(subject_id)
        proposal = _validated_proposal(proposal)
        now = self._clock()
        self._purge_expired(now)
        tombstone = self._tombstones.get(key)
        if (
            tombstone is not None
            and (
                proposal.staged_at is None
                or proposal.staged_at <= tombstone[0]
            )
        ):
            raise MemoryConflictError("A newer Forget action invalidated this proposal.")
        memory = CallerMemory(
            **_proposal_facts(proposal), consented_at=now, last_interaction_at=now
        )
        self._records[key] = (memory, now + timedelta(days=RETENTION_DAYS))
        self._tombstones.pop(key, None)
        return memory

    async def forget(self, subject_id: str) -> bool:
        key = _validate_subject_id(subject_id)
        now = self._clock()
        self._purge_expired(now)
        deleted = self._records.pop(key, None) is not None
        self._tombstones[key] = (now, now + timedelta(days=RETENTION_DAYS))
        return deleted


class SQLiteMemoryStore:
    """Encrypted SQLite adapter with one connection per async operation."""

    def __init__(
        self,
        db_path: str | Path,
        encryption_key: str,
        *,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self._codec = _EncryptedMemoryCodec(encryption_key)
        self._db_path = Path(db_path).expanduser().resolve()
        self._clock = clock
        try:
            self._db_path.parent.mkdir(parents=True, exist_ok=True)
            self._initialize()
        except (OSError, sqlite3.Error) as cause:
            raise MemoryUnavailableError("Caller memory storage could not be initialized.") from cause

    @classmethod
    def from_environment(cls) -> SQLiteMemoryStore:
        key = os.getenv("MEMORY_ENCRYPTION_KEY", "")
        path = os.getenv(
            "MEMORY_DB_PATH",
            str(Path(__file__).resolve().parents[1] / "data" / "caller-memory.sqlite3"),
        )
        return cls(path, key)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self._db_path, timeout=5.0)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA busy_timeout = 5000")
            connection.execute("PRAGMA journal_mode = WAL")
            return connection
        except sqlite3.Error:
            connection.close()
            raise

    def _initialize(self) -> None:
        with closing(self._connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            version = connection.execute("PRAGMA user_version").fetchone()[0]
            if version not in {0, SCHEMA_VERSION}:
                raise MemoryUnavailableError("Caller memory schema is not supported.")
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS caller_memory (
                    subject_key TEXT PRIMARY KEY,
                    encrypted_payload BLOB NOT NULL,
                    schema_version INTEGER NOT NULL,
                    expires_at TEXT NOT NULL
                )
                """
            )
            connection.execute(
                "CREATE INDEX IF NOT EXISTS idx_caller_memory_expiry ON caller_memory(expires_at)"
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS caller_memory_tombstone (
                    subject_key TEXT PRIMARY KEY,
                    encrypted_payload BLOB NOT NULL,
                    expires_at TEXT NOT NULL
                )
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_caller_memory_tombstone_expiry
                ON caller_memory_tombstone(expires_at)
                """
            )
            if version == 0:
                connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            self._purge_expired(connection, self._clock())

    def _purge_expired(self, connection: sqlite3.Connection, now: datetime) -> None:
        expires_at = _iso(now)
        connection.execute("DELETE FROM caller_memory WHERE expires_at <= ?", (expires_at,))
        connection.execute(
            "DELETE FROM caller_memory_tombstone WHERE expires_at <= ?", (expires_at,)
        )

    def _subject_key(self, subject_id: str) -> str:
        return self._codec.subject_key(subject_id)

    def _encrypt(self, memory: CallerMemory) -> bytes:
        return self._codec.encrypt_memory(memory)

    def _decrypt(self, encrypted: bytes) -> CallerMemory:
        return self._codec.decrypt_memory(encrypted)

    def _encrypt_tombstone(self, deleted_at: datetime) -> bytes:
        return self._codec.encrypt_tombstone(deleted_at)

    def _decrypt_tombstone(self, encrypted: bytes) -> datetime:
        return self._codec.decrypt_tombstone(encrypted)

    def _lookup_sync(self, subject_id: str) -> CallerMemory | None:
        subject_key = self._subject_key(subject_id)
        now = self._clock()
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute("BEGIN IMMEDIATE")
                self._purge_expired(connection, now)
                row = connection.execute(
                    """
                    SELECT encrypted_payload, schema_version, expires_at
                    FROM caller_memory WHERE subject_key = ?
                    """,
                    (subject_key,),
                ).fetchone()
                if row is None:
                    return None
                if row["schema_version"] != SCHEMA_VERSION:
                    raise MemoryUnavailableError("Stored caller memory schema is not supported.")
                if _parse_datetime(row["expires_at"]) <= now:
                    connection.execute(
                        "DELETE FROM caller_memory WHERE subject_key = ?", (subject_key,)
                    )
                    return None
                memory = replace(self._decrypt(row["encrypted_payload"]), last_interaction_at=now)
                connection.execute(
                    """
                    UPDATE caller_memory
                    SET encrypted_payload = ?, schema_version = ?, expires_at = ?
                    WHERE subject_key = ?
                    """,
                    (
                        self._encrypt(memory),
                        SCHEMA_VERSION,
                        _iso(now + timedelta(days=RETENTION_DAYS)),
                        subject_key,
                    ),
                )
                return memory
        except MemoryErrorBase:
            raise
        except (OSError, sqlite3.Error) as cause:
            raise MemoryUnavailableError("Caller memory storage is temporarily unavailable.") from cause

    def _save_sync(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory:
        subject_key = self._subject_key(subject_id)
        proposal = _validated_proposal(proposal)
        now = self._clock()
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute("BEGIN IMMEDIATE")
                self._purge_expired(connection, now)
                tombstone = connection.execute(
                    """
                    SELECT encrypted_payload FROM caller_memory_tombstone
                    WHERE subject_key = ?
                    """,
                    (subject_key,),
                ).fetchone()
                if (
                    tombstone is not None
                    and (
                        proposal.staged_at is None
                        or proposal.staged_at
                        <= self._decrypt_tombstone(tombstone["encrypted_payload"])
                    )
                ):
                    raise MemoryConflictError(
                        "A newer Forget action invalidated this proposal."
                    )
                memory = CallerMemory(
                    **_proposal_facts(proposal), consented_at=now, last_interaction_at=now
                )
                connection.execute(
                    """
                    INSERT INTO caller_memory(
                        subject_key, encrypted_payload, schema_version, expires_at
                    ) VALUES (?, ?, ?, ?)
                    ON CONFLICT(subject_key) DO UPDATE SET
                        encrypted_payload = excluded.encrypted_payload,
                        schema_version = excluded.schema_version,
                        expires_at = excluded.expires_at
                    """,
                    (
                        subject_key,
                        self._encrypt(memory),
                        SCHEMA_VERSION,
                        _iso(now + timedelta(days=RETENTION_DAYS)),
                    ),
                )
                connection.execute(
                    "DELETE FROM caller_memory_tombstone WHERE subject_key = ?",
                    (subject_key,),
                )
                return memory
        except MemoryErrorBase:
            raise
        except (OSError, sqlite3.Error) as cause:
            raise MemoryUnavailableError("Caller memory storage is temporarily unavailable.") from cause

    def _forget_sync(self, subject_id: str) -> bool:
        subject_key = self._subject_key(subject_id)
        now = self._clock()
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute("BEGIN IMMEDIATE")
                self._purge_expired(connection, now)
                cursor = connection.execute(
                    "DELETE FROM caller_memory WHERE subject_key = ?", (subject_key,)
                )
                connection.execute(
                    """
                    INSERT INTO caller_memory_tombstone(
                        subject_key, encrypted_payload, expires_at
                    ) VALUES (?, ?, ?)
                    ON CONFLICT(subject_key) DO UPDATE SET
                        encrypted_payload = excluded.encrypted_payload,
                        expires_at = excluded.expires_at
                    """,
                    (
                        subject_key,
                        self._encrypt_tombstone(now),
                        _iso(now + timedelta(days=RETENTION_DAYS)),
                    ),
                )
                return cursor.rowcount > 0
        except (OSError, sqlite3.Error) as cause:
            raise MemoryUnavailableError("Caller memory storage is temporarily unavailable.") from cause

    async def lookup(self, subject_id: str) -> CallerMemory | None:
        return await asyncio.to_thread(self._lookup_sync, subject_id)

    async def save(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory:
        return await asyncio.to_thread(self._save_sync, subject_id, proposal)

    async def forget(self, subject_id: str) -> bool:
        return await asyncio.to_thread(self._forget_sync, subject_id)


class MongoMemoryStore:
    """Encrypted MongoDB adapter for durable memory across agent deployments.

    A profile and its deletion tombstone share one document identity.  Conditional
    replacements make a newer Forget action win over a stale consented save.
    """

    def __init__(
        self,
        uri: str,
        encryption_key: str,
        *,
        database_name: str = "v_health",
        collection_name: str = "caller_memory",
        clock: Callable[[], datetime] = utc_now,
        client_factory: Callable[..., Any] | None = None,
    ) -> None:
        if not uri.strip():
            raise MemoryUnavailableError("MONGODB_URI is missing.")
        self._codec = _EncryptedMemoryCodec(encryption_key)
        self._clock = clock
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
            self._collection = self._client[database_name][collection_name]
            self._indexes_ready = False
        except MemoryErrorBase:
            raise
        except Exception as cause:
            raise MemoryUnavailableError(
                "MongoDB caller memory could not be initialized."
            ) from cause

    @classmethod
    def from_environment(cls) -> MongoMemoryStore:
        return cls(
            os.getenv("MONGODB_URI", ""),
            os.getenv("MEMORY_ENCRYPTION_KEY", ""),
            database_name=os.getenv("MONGODB_DATABASE", "v_health"),
            collection_name=os.getenv("MONGODB_MEMORY_COLLECTION", "caller_memory"),
        )

    def _lookup_sync(self, subject_id: str) -> CallerMemory | None:
        subject_key = self._codec.subject_key(subject_id)
        now = self._clock()
        try:
            self._ensure_indexes()
            document = self._collection.find_one({"_id": subject_key})
            if document is None or document.get("kind") != "memory":
                return None
            expires_at = document.get("expires_at")
            if not isinstance(expires_at, datetime) or _utc(expires_at) <= now:
                self._collection.delete_one(
                    {
                        "_id": subject_key,
                        "kind": "memory",
                        "event_at": document.get("event_at"),
                        "expires_at": expires_at,
                    }
                )
                return None
            memory = replace(
                self._codec.decrypt_memory(bytes(document["encrypted_payload"])),
                last_interaction_at=now,
            )
            outcome = self._collection.replace_one(
                {
                    "_id": subject_key,
                    "kind": "memory",
                    "revision": document.get("revision"),
                    "event_at": document.get("event_at"),
                },
                {
                    "_id": subject_key,
                    "kind": "memory",
                    "encrypted_payload": self._codec.encrypt_memory(memory),
                    "schema_version": SCHEMA_VERSION,
                    "revision": int(document.get("revision", 0)),
                    "event_at": now,
                    "expires_at": now + timedelta(days=RETENTION_DAYS),
                },
            )
            if outcome.matched_count == 0:
                return None
            return memory
        except MemoryErrorBase:
            raise
        except Exception as cause:
            raise MemoryUnavailableError(
                "MongoDB caller memory is temporarily unavailable."
            ) from cause

    def _prepare_sync(
        self, subject_id: str, proposal: MemoryProposal
    ) -> MemoryProposal:
        subject_key = self._codec.subject_key(subject_id)
        proposal = _validated_proposal(proposal)
        try:
            self._ensure_indexes()
            current = self._collection.find_one({"_id": subject_key})
            revision = int(current.get("revision", 0)) if current is not None else 0
            return replace(proposal, store_revision=revision)
        except MemoryErrorBase:
            raise
        except Exception as cause:
            raise MemoryUnavailableError(
                "MongoDB caller memory is temporarily unavailable."
            ) from cause

    def _save_sync(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory:
        subject_key = self._codec.subject_key(subject_id)
        proposal = _validated_proposal(proposal)
        now = self._clock()
        try:
            self._ensure_indexes()
            current = self._collection.find_one({"_id": subject_key})
            current_revision = int(current.get("revision", 0)) if current is not None else 0
            if (
                proposal.store_revision is None
                and current is not None
            ) or (
                proposal.store_revision is not None
                and proposal.store_revision != current_revision
            ):
                raise MemoryConflictError(
                    "A newer memory action invalidated this proposal."
                )
            memory = CallerMemory(
                **_proposal_facts(proposal), consented_at=now, last_interaction_at=now
            )
            replacement = {
                "_id": subject_key,
                "kind": "memory",
                "encrypted_payload": self._codec.encrypt_memory(memory),
                "schema_version": SCHEMA_VERSION,
                "revision": current_revision + 1,
                "event_at": now,
                "expires_at": now + timedelta(days=RETENTION_DAYS),
            }
            filter_query: dict[str, object] = {"_id": subject_key}
            if current is not None:
                filter_query.update(
                    {
                        "revision": current.get("revision"),
                        "event_at": current.get("event_at"),
                    }
                )
            outcome = self._collection.replace_one(
                filter_query, replacement, upsert=current is None
            )
            if outcome.matched_count == 0 and outcome.upserted_id is None:
                raise MemoryConflictError(
                    "A newer Forget action invalidated this proposal."
                )
            return memory
        except MemoryErrorBase:
            raise
        except Exception as cause:
            if getattr(cause, "code", None) == 11000:
                raise MemoryConflictError(
                    "A newer Forget action invalidated this proposal."
                ) from cause
            raise MemoryUnavailableError(
                "MongoDB caller memory is temporarily unavailable."
            ) from cause

    def _forget_sync(self, subject_id: str) -> bool:
        subject_key = self._codec.subject_key(subject_id)
        try:
            self._ensure_indexes()
            existed = False
            for _attempt in range(3):
                now = self._clock()
                current = self._collection.find_one({"_id": subject_key})
                existed = existed or (
                    current is not None and current.get("kind") == "memory"
                )
                current_revision = (
                    int(current.get("revision", 0)) if current is not None else 0
                )
                filter_query: dict[str, object] = {"_id": subject_key}
                if current is not None:
                    filter_query.update(
                        {
                            "revision": current.get("revision"),
                            "event_at": current.get("event_at"),
                        }
                    )
                try:
                    outcome = self._collection.replace_one(
                        filter_query,
                        {
                            "_id": subject_key,
                            "kind": "tombstone",
                            "encrypted_payload": self._codec.encrypt_tombstone(now),
                            "schema_version": SCHEMA_VERSION,
                            "revision": current_revision + 1,
                            "event_at": now,
                            "expires_at": now + timedelta(days=RETENTION_DAYS),
                        },
                        upsert=current is None,
                    )
                except Exception as cause:
                    if getattr(cause, "code", None) == 11000:
                        continue
                    raise
                if outcome.matched_count or outcome.upserted_id is not None:
                    return existed
            raise MemoryUnavailableError(
                "MongoDB caller memory changed repeatedly during deletion."
            )
        except Exception as cause:
            raise MemoryUnavailableError(
                "MongoDB caller memory is temporarily unavailable."
            ) from cause

    def _ensure_indexes(self) -> None:
        if self._indexes_ready:
            return
        self._collection.create_index("expires_at", expireAfterSeconds=0)
        self._indexes_ready = True

    async def lookup(self, subject_id: str) -> CallerMemory | None:
        return await asyncio.to_thread(self._lookup_sync, subject_id)

    async def prepare(
        self, subject_id: str, proposal: MemoryProposal
    ) -> MemoryProposal:
        return await asyncio.to_thread(self._prepare_sync, subject_id, proposal)

    async def save(self, subject_id: str, proposal: MemoryProposal) -> CallerMemory:
        return await asyncio.to_thread(self._save_sync, subject_id, proposal)

    async def forget(self, subject_id: str) -> bool:
        return await asyncio.to_thread(self._forget_sync, subject_id)


def _utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


def memory_store_from_environment() -> MemoryStore:
    """Select MongoDB in deployments and encrypted SQLite for local development."""

    if os.getenv("MONGODB_URI", "").strip():
        return MongoMemoryStore.from_environment()
    return SQLiteMemoryStore.from_environment()
