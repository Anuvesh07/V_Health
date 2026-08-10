from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone

import pytest
from cryptography.fernet import Fernet

from memory import MemoryConflictError, MemoryProposal, MongoMemoryStore


@dataclass
class WriteResult:
    matched_count: int = 0
    upserted_id: str | None = None


class DuplicateKey(Exception):
    code = 11000


def matches(document, query):
    for key, expected in query.items():
        if key == "$or":
            if not any(matches(document, branch) for branch in expected):
                return False
            continue
        actual = document.get(key)
        if isinstance(expected, dict):
            if "$ne" in expected and actual == expected["$ne"]:
                return False
            if "$lt" in expected and not (actual is not None and actual < expected["$lt"]):
                return False
        elif actual != expected:
            return False
    return True


class FakeCollection:
    def __init__(self):
        self.documents = {}
        self.indexes = []
        self.before_replace = None
        self.before_delete = None

    def create_index(self, key, **kwargs):
        self.indexes.append((key, kwargs))

    def find_one(self, query):
        document = self.documents.get(query.get("_id"))
        return dict(document) if document and matches(document, query) else None

    def replace_one(self, query, replacement, upsert=False):
        if self.before_replace is not None:
            callback = self.before_replace
            self.before_replace = None
            callback()
        identity = query["_id"]
        existing = self.documents.get(identity)
        if existing is not None and matches(existing, query):
            self.documents[identity] = dict(replacement)
            return WriteResult(matched_count=1)
        if existing is None and upsert:
            self.documents[identity] = dict(replacement)
            return WriteResult(upserted_id=identity)
        if existing is not None and upsert:
            raise DuplicateKey()
        return WriteResult()

    def delete_one(self, query):
        if self.before_delete is not None:
            callback = self.before_delete
            self.before_delete = None
            callback()
        document = self.documents.get(query["_id"])
        if document is not None and matches(document, query):
            self.documents.pop(query["_id"], None)


class FakeDatabase:
    def __init__(self):
        self.collections = {}

    def __getitem__(self, name):
        return self.collections.setdefault(name, FakeCollection())


class FakeAdmin:
    def command(self, command):
        assert command == "ping"


class FakeClient:
    def __init__(self):
        self.admin = FakeAdmin()
        self.databases = {}

    def factory(self, *_args, **_kwargs):
        return self

    def __getitem__(self, name):
        return self.databases.setdefault(name, FakeDatabase())


class Clock:
    def __init__(self):
        self.now = datetime(2026, 8, 10, tzinfo=timezone.utc)

    def __call__(self):
        return self.now


def proposal(name="Asha"):
    return MemoryProposal.create(name=name, language_preference="hindi", age_band="adult")


@pytest.mark.asyncio
async def test_mongo_memory_is_encrypted_and_survives_store_recreation():
    client = FakeClient()
    clock = Clock()
    key = Fernet.generate_key().decode()
    first = MongoMemoryStore(
        "mongodb://example",
        key,
        clock=clock,
        client_factory=client.factory,
    )
    await first.save("caller-one", proposal())

    collection = client["v_health"]["caller_memory"]
    stored = next(iter(collection.documents.values()))
    assert b"Asha" not in bytes(stored["encrypted_payload"])
    assert "caller-one" not in collection.documents
    assert collection.indexes == [("expires_at", {"expireAfterSeconds": 0})]

    restarted = MongoMemoryStore(
        "mongodb://example",
        key,
        clock=clock,
        client_factory=client.factory,
    )
    recalled = await restarted.lookup("caller-one")
    assert recalled is not None
    assert recalled.name == "Asha"
    assert await restarted.forget("caller-one") is True
    assert await first.lookup("caller-one") is None


@pytest.mark.asyncio
async def test_mongo_newer_forget_blocks_stale_staged_save():
    client = FakeClient()
    clock = Clock()
    store = MongoMemoryStore(
        "mongodb://example",
        Fernet.generate_key().decode(),
        clock=clock,
        client_factory=client.factory,
    )
    staged = replace(proposal("Updated"), staged_at=clock.now)
    clock.now += timedelta(seconds=1)
    await store.forget("caller")

    with pytest.raises(MemoryConflictError):
        await store.save("caller", staged)


@pytest.mark.asyncio
async def test_mongo_lookup_does_not_disclose_memory_when_concurrent_forget_wins():
    client = FakeClient()
    clock = Clock()
    store = MongoMemoryStore(
        "mongodb://example",
        Fernet.generate_key().decode(),
        clock=clock,
        client_factory=client.factory,
    )
    await store.save("caller", proposal())
    collection = client["v_health"]["caller_memory"]
    subject_key = next(iter(collection.documents))

    def install_tombstone():
        deleted_at = clock.now + timedelta(seconds=1)
        collection.documents[subject_key] = {
            "_id": subject_key,
            "kind": "tombstone",
            "encrypted_payload": store._codec.encrypt_tombstone(deleted_at),
            "schema_version": 2,
            "event_at": deleted_at,
            "expires_at": deleted_at + timedelta(days=90),
        }

    collection.before_replace = install_tombstone

    assert await store.lookup("caller") is None
    assert collection.documents[subject_key]["kind"] == "tombstone"


@pytest.mark.asyncio
async def test_expiry_cleanup_cannot_delete_a_concurrently_refreshed_profile():
    client = FakeClient()
    clock = Clock()
    store = MongoMemoryStore(
        "mongodb://example",
        Fernet.generate_key().decode(),
        clock=clock,
        client_factory=client.factory,
    )
    await store.save("caller", proposal())
    collection = client["v_health"]["caller_memory"]
    subject_key = next(iter(collection.documents))
    collection.documents[subject_key]["expires_at"] = clock.now - timedelta(seconds=1)

    def refresh_profile():
        collection.documents[subject_key]["event_at"] = clock.now + timedelta(seconds=1)
        collection.documents[subject_key]["expires_at"] = clock.now + timedelta(days=90)

    collection.before_delete = refresh_profile

    assert await store.lookup("caller") is None
    assert collection.documents[subject_key]["kind"] == "memory"


@pytest.mark.asyncio
async def test_revision_prevents_clock_skew_from_resurrecting_forgotten_memory():
    client = FakeClient()
    key = Fernet.generate_key().decode()
    slow_clock = Clock()
    fast_clock = Clock()
    fast_clock.now += timedelta(hours=2)
    slow = MongoMemoryStore(
        "mongodb://example", key, clock=slow_clock, client_factory=client.factory
    )
    fast = MongoMemoryStore(
        "mongodb://example", key, clock=fast_clock, client_factory=client.factory
    )
    await slow.save("caller", proposal())
    stale = await slow.prepare("caller", proposal("Stale Update"))

    await fast.forget("caller")

    with pytest.raises(MemoryConflictError):
        await slow.save("caller", stale)

    fresh = await slow.prepare("caller", proposal("Fresh Consent"))
    saved = await slow.save("caller", fresh)
    assert saved.name == "Fresh Consent"


@pytest.mark.asyncio
async def test_lookup_cannot_overwrite_equal_timestamp_concurrent_save():
    client = FakeClient()
    clock = Clock()
    store = MongoMemoryStore(
        "mongodb://example",
        Fernet.generate_key().decode(),
        clock=clock,
        client_factory=client.factory,
    )
    await store.save("caller", proposal("Original"))
    collection = client["v_health"]["caller_memory"]
    subject_key = next(iter(collection.documents))

    def install_concurrent_save():
        document = collection.documents[subject_key]
        current = store._codec.decrypt_memory(bytes(document["encrypted_payload"]))
        collection.documents[subject_key] = {
            **document,
            "encrypted_payload": store._codec.encrypt_memory(
                replace(current, name="Newer Consent")
            ),
            "revision": document["revision"] + 1,
        }

    collection.before_replace = install_concurrent_save

    assert await store.lookup("caller") is None
    assert (await store.lookup("caller")).name == "Newer Consent"
