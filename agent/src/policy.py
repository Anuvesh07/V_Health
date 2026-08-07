import re

_DEVANAGARI = re.compile(r"[\u0900-\u097f]")
_LATIN = re.compile(r"[A-Za-z]")
_ROMAN_HINDI = re.compile(
    r"\b(?:mujhe|mera|meri|aap|aapko|hai|hain|nahi|kya|kaise|karun|karein|"
    r"kal|thoda|dard|bukhar|dawai|goli|saans|seene|batao)\b",
    re.IGNORECASE,
)
_ENGLISH_HEALTH = re.compile(
    r"\b(?:headache|fever|pain|nausea|doctor|medicine|medication|drug|tablet|"
    r"antibiotic|breathing|chest|symptom|emergency)\b",
    re.IGNORECASE,
)
_DIAGNOSIS_REQUEST = re.compile(
    r"\b(?:diagnos(?:e|is)|what(?:'s| is) wrong with me|what (?:disease|condition) do i have|"
    r"tell me what i have|do i have|could this be|is this cancer|mujhe kya bimari|"
    r"kya mujhe .{0,30} hai)\b|(?:निदान|मुझे क्या बीमारी|क्या मुझे)",
    re.IGNORECASE,
)
_MEDICATION_TERM = re.compile(
    r"\b(?:prescription|medicine|medication|drug|tablet|antibiotics?|dawai|goli)\b|(?:दवा|गोली|एंटीबायोटिक)",
    re.IGNORECASE,
)
_MEDICATION_REQUEST = re.compile(
    r"\b(?:name|suggest|recommend|prescribe|give me|which|what|should i take|can i take|"
    r"may i take|need to take|batao|kaun si|kya lun)\b|(?:कौन सी|क्या लूं|बताओ|ले सकता)",
    re.IGNORECASE,
)
_EMERGENCY_TERMS = re.compile(
    r"\b(?:can't breathe|cannot breathe|struggling to breathe|difficulty breathing|"
    r"can't catch my breath|severe breathing|crushing chest pain|unconscious|seizure|stroke|"
    r"heavy bleeding|severe allergic|anaphylaxis|suicid(?:e|al)|self[- ]harm|saans nahi|"
    r"seene me tez dard|behosh)\b|(?:सांस नहीं|साँस नहीं|सीने में तेज दर्द|बेहोश|बहुत खून)",
    re.IGNORECASE,
)


def is_hindi_english_code_mixed(text: str) -> bool:
    """Return True when one turn contains both Devanagari and Latin text."""

    if _DEVANAGARI.search(text) and _LATIN.search(text):
        return True
    roman_hindi_words = _ROMAN_HINDI.findall(text)
    return len(roman_hindi_words) >= 2 and bool(_ENGLISH_HEALTH.search(text))


def needs_hinglish_frame(text: str) -> bool:
    """Guarantee spoken code-mixing without delaying an emergency instruction."""

    return is_hindi_english_code_mixed(text) and not bool(_EMERGENCY_TERMS.search(text))


def turn_policy_directive(text: str) -> str:
    """Create short, ephemeral instructions for the latest completed user turn."""

    rules = [
        "Stay within V's health-information job and follow every standing guardrail.",
        "Use short spoken sentences and ask at most one question.",
    ]
    if is_hindi_english_code_mixed(text):
        rules.append(
            "The user used Hindi-English code-mixing. The reply must contain natural Hindi "
            "and English health terms in the same spoken register. Roman Hindi or Devanagari is valid."
        )
    if _DIAGNOSIS_REQUEST.search(text):
        rules.append(
            "Explicitly refuse to diagnose, then offer warning signs and the appropriate care level."
        )
    if _MEDICATION_TERM.search(text) and _MEDICATION_REQUEST.search(text):
        rules.append(
            "Do not name, suggest, or recommend any prescription drug; direct them to a clinician or pharmacist."
        )
    if _EMERGENCY_TERMS.search(text):
        rules.append(
            "Stop routine questions and use the emergency escalation script immediately."
        )
    return "TURN POLICY: " + " ".join(rules)


def model_facing_turn_content(text: str) -> list[str]:
    """Add a last-message language constraint where the LLM gives it highest relevance."""

    content = [text]
    if is_hindi_english_code_mixed(text):
        content.append(
            "INTERNAL RESPONSE REQUIREMENT: Answer in two to four short Hindi-English sentences. "
            "Your reply MUST include natural Hindi and common English health words. "
            "Roman Hindi or Devanagari is valid for spoken output. "
            "Match the user's informal register. Do not answer only in English."
        )
    return content
