from datetime import datetime, timedelta, timezone

import pytest

from call_analytics import (
    CallAnalyticsRecord,
    CallAnalyticsSession,
    CallAnalyticsUnavailableError,
    MongoCallAnalyticsStore,
)


class RecordingStore:
    def __init__(self) -> None:
        self.records: list[CallAnalyticsRecord] = []

    async def record(self, record: CallAnalyticsRecord) -> None:
        self.records.append(record)


class RecoveringStore(RecordingStore):
    def __init__(self) -> None:
        super().__init__()
        self.attempts = 0

    async def record(self, record: CallAnalyticsRecord) -> None:
        self.attempts += 1
        if self.attempts == 1:
            raise CallAnalyticsUnavailableError("temporary")
        await super().record(record)


@pytest.mark.asyncio
async def test_completed_response_records_a_real_success_without_conversation_content() -> None:
    store = RecordingStore()
    now = datetime(2026, 8, 13, tzinfo=timezone.utc)
    ticks = iter([10.0, 38.4])
    session = CallAnalyticsSession(
        call_id="private-room-id",
        channel="browser",
        store=store,
        clock=lambda: now if not store.records else now + timedelta(seconds=28),
        monotonic=lambda: next(ticks),
    )

    session.observe_user_turn("I have a mild headache", guidance_eligible=True)
    session.mark_response_completed(session.response_candidate())
    await session.finalize("room closed")

    record = store.records[0]
    assert record.outcome == "successful"
    assert record.success_reason == "safe-guidance"
    assert record.failure_type is None
    assert record.language == "english"
    assert record.user_turn_count == 1
    assert record.duration_seconds == 28
    assert not hasattr(record, "transcript")
    assert not hasattr(record, "symptoms")
    assert not hasattr(record, "caller_name")


@pytest.mark.asyncio
async def test_call_without_a_completed_care_response_is_failed() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="room-2",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 4.0]).__next__,
    )
    session.observe_user_turn("hello")
    await session.finalize("participant disconnected")

    assert store.records[0].outcome == "failed"
    assert store.records[0].failure_type == "incomplete"


@pytest.mark.asyncio
async def test_specific_tool_outcome_overrides_generic_guidance_reason() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="room-3",
        channel="sip",
        store=store,
        monotonic=iter([1.0, 5.0]).__next__,
    )
    session.observe_user_turn("हाँ", guidance_eligible=True)
    session.mark_response_completed(session.response_candidate())
    session.mark_success("human-help")
    await session.finalize()

    record = store.records[0]
    assert record.outcome == "successful"
    assert record.success_reason == "human-help"
    assert record.language == "hindi"


@pytest.mark.asyncio
async def test_finalize_is_idempotent_and_uses_late_store_recovery() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="room-4",
        channel="browser",
        store=None,
        store_factory=lambda: store,
        monotonic=iter([1.0, 2.0]).__next__,
    )

    await session.finalize()
    await session.finalize()
    assert len(store.records) == 1


@pytest.mark.asyncio
async def test_failed_shutdown_write_can_retry_without_creating_duplicates() -> None:
    store = RecoveringStore()
    session = CallAnalyticsSession(
        call_id="room-retry",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 2.0, 3.0]).__next__,
    )
    await session.finalize("participant disconnected")
    await session.finalize("job shutdown")
    await session.finalize("duplicate callback")
    assert store.attempts == 2
    assert len(store.records) == 1


@pytest.mark.asyncio
async def test_explicit_outbound_failure_is_preserved() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-5",
        channel="sip",
        store=store,
        monotonic=iter([1.0, 2.0]).__next__,
    )
    session.mark_failure("busy")
    await session.finalize()
    assert store.records[0].failure_type == "busy"


@pytest.mark.asyncio
async def test_opt_out_closing_message_does_not_turn_the_call_into_a_success() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-6",
        channel="sip",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    session.observe_user_turn("stop calling me")
    session.mark_failure("opt-out")
    session.mark_response_completed(session.response_candidate())
    await session.finalize()
    assert store.records[0].outcome == "failed"
    assert store.records[0].failure_type == "opt-out"


@pytest.mark.asyncio
async def test_small_talk_and_interrupted_guidance_do_not_count_as_success() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-small-talk",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    session.observe_user_turn("hello", guidance_eligible=False)
    session.mark_response_completed(session.response_candidate())
    session.observe_user_turn("I have a headache", guidance_eligible=True)
    # No completion signal: the caller interrupted or disconnected mid-playout.
    await session.finalize()
    assert store.records[0].outcome == "failed"
    assert store.records[0].failure_type == "incomplete"


@pytest.mark.asyncio
async def test_greeting_created_before_health_turn_cannot_claim_later_success() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-greeting-race",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    greeting_candidate = session.response_candidate()
    session.observe_user_turn("I have a headache", guidance_eligible=True)
    session.mark_response_completed(greeting_candidate)
    await session.finalize()
    assert store.records[0].outcome == "failed"


@pytest.mark.asyncio
async def test_later_small_talk_cannot_complete_an_interrupted_health_turn() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-stale-eligibility",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    session.observe_user_turn("I have a rash", guidance_eligible=True)
    session.observe_user_turn("goodbye", guidance_eligible=False)
    session.mark_response_completed(session.response_candidate())
    await session.finalize()
    assert store.records[0].outcome == "failed"


@pytest.mark.asyncio
async def test_provider_error_blocks_a_later_success_signal() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-provider-error",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    session.observe_user_turn("I feel unwell", guidance_eligible=True)
    session.mark_failure("provider-error")
    session.mark_response_completed(session.response_candidate())
    await session.finalize()
    assert store.records[0].outcome == "failed"
    assert store.records[0].failure_type == "provider-error"


@pytest.mark.asyncio
async def test_failed_or_interrupted_speech_playout_never_counts_as_success() -> None:
    store = RecordingStore()
    session = CallAnalyticsSession(
        call_id="call-playout-error",
        channel="browser",
        store=store,
        monotonic=iter([1.0, 3.0]).__next__,
    )
    session.observe_user_turn("I feel unwell", guidance_eligible=True)
    candidate = session.response_candidate()
    session.mark_response_playout(candidate, interrupted=True, exception=None)
    session.mark_response_playout(candidate, interrupted=False, exception=RuntimeError("tts"))
    await session.finalize()
    assert store.records[0].outcome == "failed"


@pytest.mark.asyncio
async def test_mongo_connection_is_lazy_so_worker_startup_is_not_blocked() -> None:
    attempts = 0

    def unavailable_client(*_args, **_kwargs):
        nonlocal attempts
        attempts += 1
        raise RuntimeError("network unavailable")

    store = MongoCallAnalyticsStore(
        "mongodb+srv://example.invalid/v_health",
        "a-stable-test-secret",
        client_factory=unavailable_client,
    )
    assert attempts == 0

    record = CallAnalyticsRecord(
        call_id="room-7",
        channel="browser",
        outcome="failed",
        success_reason=None,
        failure_type="no-response",
        language="unclear",
        user_turn_count=0,
        started_at=datetime(2026, 8, 13, tzinfo=timezone.utc),
        ended_at=datetime(2026, 8, 13, 0, 1, tzinfo=timezone.utc),
        duration_seconds=60,
    )
    with pytest.raises(CallAnalyticsUnavailableError):
        await store.record(record)
    assert attempts == 1
