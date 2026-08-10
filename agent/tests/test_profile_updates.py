from datetime import datetime, timezone

from memory import CallerMemory
from profile_updates import detect_profile_update


def make_memory() -> CallerMemory:
    return CallerMemory(
        name="Asha",
        language_preference="english",
        age_band="unknown",
        ongoing_conditions=(),
        previous_triage_outcome="unknown",
        consented_at=datetime(2024, 1, 1, tzinfo=timezone.utc),
        last_interaction_at=datetime(2024, 1, 1, tzinfo=timezone.utc),
    )


def test_detects_language_and_age_update_from_user_text() -> None:
    proposal = detect_profile_update(
        "Please change my language to Hindi and my age band to adult.",
        make_memory(),
    )

    assert proposal is not None
    assert proposal.name == "Asha"
    assert proposal.language_preference == "hindi"
    assert proposal.age_band == "adult"


def test_ignores_non_profile_requests() -> None:
    assert detect_profile_update("How do I manage a fever?", make_memory()) is None


def test_detects_natural_preference_request_without_language_keyword() -> None:
    proposal = detect_profile_update("I prefer Hindi from now on", make_memory())
    assert proposal is not None
    assert proposal.language_preference == "hindi"


def test_older_adult_is_not_misclassified_as_adult() -> None:
    proposal = detect_profile_update("Change my age band to older adult", make_memory())
    assert proposal is not None
    assert proposal.age_band == "older-adult"


def test_detects_devanagari_language_preference_request() -> None:
    proposal = detect_profile_update("अब हिंदी में बात करो", make_memory())
    assert proposal is not None
    assert proposal.language_preference == "hindi"


def test_call_me_name_update_is_case_insensitive() -> None:
    proposal = detect_profile_update("Please CALL ME Meera", make_memory())

    assert proposal is not None
    assert proposal.name == "Meera"
