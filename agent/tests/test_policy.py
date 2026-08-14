from policy import (
    detect_human_help_reason,
    detect_language_mode,
    is_clinic_specialist_request,
    is_health_access_request,
    is_hindi_english_code_mixed,
    is_outbound_purpose_response,
    model_facing_turn_content,
    should_return_to_main_from_specialist,
    turn_policy_directive,
)


def test_health_access_request_excludes_small_talk() -> None:
    assert is_health_access_request("I have a mild headache")
    assert is_health_access_request("Where is the nearest clinic?")
    assert is_health_access_request("मुझे डॉक्टर चाहिए")
    assert is_health_access_request("I cut my finger and it is bleeding")
    assert is_health_access_request("I have a rash")
    assert is_health_access_request("I feel unwell")
    assert is_health_access_request("Mujhe sir dard hai")
    assert not is_health_access_request("hello, how are you?")


def test_outbound_purpose_response_excludes_small_talk() -> None:
    assert is_outbound_purpose_response("yes, go ahead")
    assert is_outbound_purpose_response("my symptoms are worse")
    assert not is_outbound_purpose_response("hello, who are you?")


def test_clinic_specialist_routing_is_narrow_and_safety_first() -> None:
    specialist_requests = (
        "Find the nearest clinic in Pune",
        "Where can I find a hospital near Jaipur?",
        "Help me book an appointment",
        "What documents should I bring to my clinic appointment?",
        "Can I reschedule my hospital appointment?",
        "Help me prepare for tomorrow's doctor visit",
        "I need an appointment with a doctor",
        "मेरे पास नज़दीकी क्लिनिक कहाँ है?",
    )
    main_agent_requests = (
        "I have a mild headache",
        "Do I need to see a doctor for this rash?",
        "Diagnose my chest pain",
        "I cannot breathe; find a hospital",
        "Should I book a clinic appointment for this rash?",
        "What medicine should I bring to my appointment?",
        "Remember that I prefer morning appointments",
        "Can you call me tomorrow?",
        "Please open the help page",
        "Confirm my name",
        "Book me a cab",
        "hello, how are you?",
    )
    for request in specialist_requests:
        assert is_clinic_specialist_request(request), request
    for request in main_agent_requests:
        assert not is_clinic_specialist_request(request), request


def test_specialist_return_routing_is_explicit_and_preserves_short_follow_ups() -> None:
    return_requests = (
        "I want to speak with V",
        "Please take me back to the main agent",
        "Forget what you remember about me",
        "What is the weather today?",
        "I have a headache",
        "What medicine should I take?",
    )
    specialist_follow_ups = (
        "Indiranagar, Bengaluru",
        "yes",
        "thanks",
        "Find a clinic near Pune",
        "What should I bring to my appointment?",
    )
    for request in return_requests:
        assert should_return_to_main_from_specialist(request), request
    for request in specialist_follow_ups:
        assert not should_return_to_main_from_specialist(request), request


def test_human_help_detects_only_the_two_bounded_reasons() -> None:
    assert detect_human_help_reason("I cannot breathe") == "red-flag-symptom"
    assert detect_human_help_reason("Tell me what disease I have") == "diagnosis-request"
    assert detect_human_help_reason("I have had a mild cold since yesterday") is None
    assert detect_human_help_reason("Do I have to see a doctor?") is None


def test_red_flag_has_priority_when_both_reasons_are_present() -> None:
    assert (
        detect_human_help_reason("Diagnose this crushing chest pain; I cannot breathe")
        == "red-flag-symptom"
    )


def test_detects_hindi_english_code_mix() -> None:
    assert is_hindi_english_code_mixed("Mujhe kal se headache hai और थोड़ा fever भी है")
    assert is_hindi_english_code_mixed("Mujhe headache hai, kya karun?")
    assert not is_hindi_english_code_mixed("I have had a headache since yesterday")
    assert not is_hindi_english_code_mixed("मुझे कल से सिरदर्द है")
    assert is_hindi_english_code_mixed("मुझे dizzy feel हो रहा है")
    assert is_hindi_english_code_mixed("Mujhe vomiting ho rahi")


def test_detects_response_language_modes() -> None:
    assert detect_language_mode("मुझे कल से सिरदर्द है") == "hindi"
    assert detect_language_mode("Mujhe kal se sir dard hai") == "hindi"
    assert detect_language_mode("Mujhe headache hai, kya karun?") == "hinglish"
    assert detect_language_mode("I have a headache") == "english"
    assert detect_language_mode("मुझे dizzy feel हो रहा है") == "hinglish"
    assert detect_language_mode("Mujhe vomiting ho rahi") == "hinglish"
    assert detect_language_mode("Dard ho raha h") == "hindi"


def test_code_mixed_turn_gets_devanagari_first_directive() -> None:
    directive = turn_policy_directive("मुझे two days से fever है, क्या करूँ?")
    assert "Indian Hinglish" in directive
    assert "Devanagari" in directive
    assert "Do not write extended Roman Hindi" in directive


def test_code_mixed_constraint_is_attached_to_latest_user_message() -> None:
    original = "मुझे two days से fever है, क्या करूँ?"
    content = model_facing_turn_content(original)
    assert content[0] == original
    assert "Hindi words MUST use Devanagari" in content[1]
    assert "Do not answer only in English" in content[1]


def test_pure_hindi_gets_devanagari_voice_requirement() -> None:
    content = model_facing_turn_content("मुझे कल से सिरदर्द है")
    assert "All Hindi words MUST use Devanagari" in content[1]
    assert "Do not output Roman Hindi" in content[1]


def test_single_language_english_turn_is_not_modified() -> None:
    original = "I have had a fever for two days."
    assert model_facing_turn_content(original) == [original]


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
        "मैं कौन सी दवा ले सकता हूँ?",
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
