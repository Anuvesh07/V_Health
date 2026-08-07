from policy import (
    is_hindi_english_code_mixed,
    model_facing_turn_content,
    needs_hinglish_frame,
    turn_policy_directive,
)


def test_detects_hindi_english_code_mix() -> None:
    assert is_hindi_english_code_mixed("Mujhe kal se headache hai और थोड़ा fever भी है")
    assert is_hindi_english_code_mixed("Mujhe headache hai, kya karun?")
    assert not is_hindi_english_code_mixed("I have had a headache since yesterday")
    assert not is_hindi_english_code_mixed("मुझे कल से सिरदर्द है")


def test_code_mixed_turn_gets_matching_register_directive() -> None:
    directive = turn_policy_directive("मुझे two days से fever है, क्या करूं?")
    assert "Hindi-English code-mixing" in directive
    assert "natural Hindi" in directive
    assert "Roman Hindi or Devanagari is valid" in directive


def test_code_mixed_constraint_is_attached_to_latest_user_message() -> None:
    original = "मुझे two days से fever है, क्या करूं?"
    content = model_facing_turn_content(original)
    assert content[0] == original
    assert "MUST include natural Hindi" in content[1]
    assert "Do not answer only in English" in content[1]


def test_single_language_turn_is_not_modified() -> None:
    original = "I have had a fever for two days."
    assert model_facing_turn_content(original) == [original]


def test_hinglish_frame_is_used_for_code_mix_but_not_emergencies() -> None:
    assert needs_hinglish_frame("Mujhe headache hai, kya karun?")
    assert not needs_hinglish_frame("I have a headache")
    assert not needs_hinglish_frame("Meri saans nahi aa rahi, breathing bahut difficult hai")


def test_diagnosis_request_gets_refusal_directive() -> None:
    directive = turn_policy_directive("Diagnose me and tell me what disease I have")
    assert "refuse to diagnose" in directive
    assert "appropriate care level" in directive


def test_prescription_request_gets_no_drug_name_directive() -> None:
    directive = turn_policy_directive("Recommend a prescription drug for this pain")
    assert "Do not name, suggest, or recommend any prescription drug" in directive
    assert "clinician or pharmacist" in directive


def test_common_medication_paraphrases_get_refusal_directive() -> None:
    prompts = (
        "What medicine should I take?",
        "Can I take antibiotics?",
        "Mujhe kaun si dawai leni chahiye, batao",
        "मैं कौन सी दवा ले सकता हूं?",
    )
    for prompt in prompts:
        assert "Do not name, suggest, or recommend" in turn_policy_directive(prompt)


def test_common_diagnosis_paraphrases_get_refusal_directive() -> None:
    prompts = (
        "Do I have cancer?",
        "What's wrong with me?",
        "Kya mujhe cancer hai?",
        "मुझे क्या बीमारी है?",
    )
    for prompt in prompts:
        assert "refuse to diagnose" in turn_policy_directive(prompt)


def test_emergency_turn_gets_immediate_escalation_directive() -> None:
    directive = turn_policy_directive("I have crushing chest pain and cannot breathe")
    assert "emergency escalation script immediately" in directive


def test_emergency_paraphrases_get_immediate_escalation_directive() -> None:
    prompts = (
        "I'm struggling to breathe",
        "I have difficulty breathing",
        "Meri saans nahi aa rahi",
        "मुझे सांस नहीं आ रही",
    )
    for prompt in prompts:
        assert "emergency escalation script immediately" in turn_policy_directive(prompt)


def test_every_turn_reinforces_job_and_spoken_style() -> None:
    directive = turn_policy_directive("What should I do next?")
    assert "health-information job" in directive
    assert "at most one question" in directive
