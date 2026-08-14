from prompt import GREETING, SYSTEM_PROMPT


def test_prompt_has_day_two_structure_and_three_objectives() -> None:
    for section in (
        "IDENTITY",
        "OBJECTIVES",
        "KNOWLEDGE AND LIMITS",
        "LANGUAGE",
        "GUARDRAILS",
        "ESCALATION SCRIPT",
        "STYLE FOR SPEECH",
    ):
        assert section in SYSTEM_PROMPT
    objectives = SYSTEM_PROMPT.split("OBJECTIVES", 1)[1].split("KNOWLEDGE AND LIMITS", 1)[0]
    assert all(f"{number}." in objectives for number in range(1, 4))
    assert "4." not in objectives


def test_prompt_contains_health_access_hard_limits() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "not a doctor" in normalized
    assert "never diagnose" in normalized
    assert "never prescribe" in normalized
    assert "never provide or change a medicine dose" in normalized
    assert "never recommend antibiotics" in normalized
    assert "never claim home care is definitely sufficient" in normalized
    assert "never invent" in normalized


def test_prompt_never_names_a_prescription_drug_as_treatment() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "never prescribe, recommend, or name a prescription drug" in normalized
    assert "clinician or pharmacist" in normalized


def test_prompt_contains_emergency_escalation_script() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "local emergency number" in normalized
    assert "nearest emergency" in normalized
    assert "ask someone nearby" in normalized
    assert "do not wait for this conversation" in normalized


def test_prompt_mirrors_code_mixed_language_and_register() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "hindi-english" in normalized
    assert "conversational register" in normalized
    assert "devanagari" in normalized
    assert "do not mirror the roman script" in normalized


def test_prompt_stays_on_job_across_turns() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "stay in this health-information job across the whole conversation" in normalized
    assert "unrelated requests" in normalized


def test_greeting_states_identity_job_and_limits_in_voice_length() -> None:
    normalized = GREETING.lower()
    assert "i'm v" in normalized
    assert "health information companion" in normalized
    assert "safe next step" in normalized
    assert "can't diagnose or prescribe" in normalized
    assert len(GREETING.split()) < 40


def test_speech_style_avoids_screen_first_output() -> None:
    normalized = SYSTEM_PROMPT.lower()
    assert "under 20 words" in normalized
    assert "two to five short sentences" in normalized
    assert "ask one question at a time" in normalized
    assert "avoid bullet lists" in normalized


def test_prompt_hands_clinic_navigation_to_the_specialist() -> None:
    normalized = " ".join(SYSTEM_PROMPT.lower().split())
    assert "call handoff_to_clinic_specialist" in normalized
    assert "find or contact a clinic" in normalized
    assert "do not hand off a general symptom question" in normalized
    assert "should not need to repeat the request" in normalized


def test_prompt_never_turns_optional_memory_failure_into_spoken_conversation() -> None:
    normalized = " ".join(SYSTEM_PROMPT.lower().split())
    assert "application code performs the memory lookup" in normalized
    assert "never announce, apologize for, or speculate about a memory-system problem" in normalized
