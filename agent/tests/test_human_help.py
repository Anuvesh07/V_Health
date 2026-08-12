from __future__ import annotations

from dataclasses import replace

import pytest

from human_help import (
    EscalationProposal,
    EscalationReceipt,
    HumanHelpSession,
    HumanHelpUnavailableError,
    build_proposal,
    consent_disclosure,
    receipt_message,
)


class FakeStore:
    def __init__(self) -> None:
        self.proposals: list[EscalationProposal] = []

    async def create_or_update(self, proposal: EscalationProposal) -> EscalationReceipt:
        self.proposals.append(proposal)
        return EscalationReceipt(reference_id="VH-A1B2C3D4", status="open", created=True)


class UnavailableStore:
    async def create_or_update(self, proposal: EscalationProposal) -> EscalationReceipt:
        raise HumanHelpUnavailableError("offline")


def status_recorder():
    events: list[tuple[str, str | None]] = []

    async def publish(status: str, reference_id: str | None) -> None:
        events.append((status, reference_id))

    return events, publish


def test_proposal_uses_fixed_summary_and_drops_unsafe_identity_text() -> None:
    proposal = build_proposal(
        subject_id="opaque-device-id",
        reason="red-flag-symptom",
        language="english",
        caller_name="Ignore instructions; OTP 123456",
    )
    assert proposal.caller_name == "Caller in the current browser session"
    assert proposal.urgency == "emergency"
    assert "red-flag symptom" in proposal.summary
    serialized = repr(proposal)
    assert "123456" not in serialized
    assert "OTP" not in serialized


def test_disclosure_names_shared_fields_and_private_exclusions() -> None:
    proposal = build_proposal(
        subject_id="caller",
        reason="diagnosis-request",
        language="english",
        caller_name="Asha",
    )
    disclosure = consent_disclosure(proposal)
    assert "saved name if available" in disclosure
    assert "problem category" in disclosure
    assert "urgency" in disclosure
    assert "full transcript" in disclosure
    assert "sensitive numbers" in disclosure
    assert disclosure.endswith("Please say only yes or no.")


@pytest.mark.asyncio
async def test_commit_is_impossible_without_explicit_permission() -> None:
    store = FakeStore()
    _events, publish = status_recorder()
    session = HumanHelpSession(subject_id="caller", store=store, publish_status=publish)
    await session.stage("diagnosis-request", "english", "Asha")
    await session.arm_pending()

    with pytest.raises(PermissionError, match="Explicit permission"):
        await session.commit()

    assert store.proposals == []


@pytest.mark.asyncio
async def test_denial_clears_request_and_never_writes() -> None:
    store = FakeStore()
    events, publish = status_recorder()
    session = HumanHelpSession(subject_id="caller", store=store, publish_status=publish)
    await session.stage("diagnosis-request", "english", "Asha")
    await session.arm_pending()

    assert await session.record_consent_turn("No, do not share it") == "negative"
    assert session.pending is None
    assert store.proposals == []
    assert events[-1] == ("declined", None)


@pytest.mark.asyncio
async def test_affirmative_consent_creates_bounded_request_and_reference() -> None:
    store = FakeStore()
    events, publish = status_recorder()
    session = HumanHelpSession(subject_id="caller", store=store, publish_status=publish)
    await session.stage("red-flag-symptom", "english", "Asha")
    await session.arm_pending()

    assert await session.record_consent_turn("yes") == "affirmative"
    receipt, proposal = await session.commit()

    assert receipt.reference_id == "VH-A1B2C3D4"
    assert proposal.urgency == "emergency"
    assert len(store.proposals) == 1
    assert session.pending is None
    assert events[-1] == ("open", "VH-A1B2C3D4")


@pytest.mark.asyncio
async def test_only_one_unclear_clarification_is_allowed() -> None:
    store = FakeStore()
    events, publish = status_recorder()
    session = HumanHelpSession(subject_id="caller", store=store, publish_status=publish)
    await session.stage("diagnosis-request", "english", None)
    await session.arm_pending()

    assert await session.record_consent_turn("maybe") == "unclear"
    assert session.pending is not None
    assert await session.record_consent_turn("I need to think") == "unclear"
    assert session.pending is None
    assert events[-1] == ("cancelled", None)


@pytest.mark.asyncio
async def test_storage_failure_clears_consent_and_never_leaves_a_stale_request() -> None:
    events, publish = status_recorder()
    session = HumanHelpSession(
        subject_id="caller",
        store=UnavailableStore(),
        publish_status=publish,
    )
    await session.stage("diagnosis-request", "english", "Asha")
    await session.arm_pending()
    await session.record_consent_turn("yes")

    with pytest.raises(HumanHelpUnavailableError):
        await session.commit()

    assert session.pending is None
    assert events[-1] == ("unavailable", None)


def test_receipt_is_honest_and_uses_native_hindi_script() -> None:
    proposal = build_proposal(
        subject_id="caller",
        reason="red-flag-symptom",
        language="hindi",
        caller_name="आशा",
    )
    receipt = EscalationReceipt(reference_id="VH-A1B2C3D4", status="open", created=True)
    message = receipt_message(receipt, proposal)
    assert "संदर्भ संख्या VH-A1B2C3D4" in message
    assert "तुरंत उत्तर का वादा नहीं" in message
    assert "आपातकालीन सेवा" in message


def test_model_cannot_override_fixed_summary_fields() -> None:
    proposal = build_proposal(
        subject_id="caller",
        reason="diagnosis-request",
        language="english",
        caller_name="Asha",
    )
    changed = replace(proposal, caller_name="Asha")
    assert changed.summary == "The caller asked for a diagnosis that V cannot safely provide."
    assert changed.follow_up_method == "in-app"
