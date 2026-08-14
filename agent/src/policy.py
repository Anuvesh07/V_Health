import re
from typing import Literal

LanguageMode = Literal["english", "hindi", "hinglish", "unclear"]
HumanHelpReason = Literal["red-flag-symptom", "diagnosis-request"]

_DEVANAGARI = re.compile(r"[\u0900-\u097f]")
_LATIN = re.compile(r"[A-Za-z]")
_ROMAN_HINDI = re.compile(
    r"\b(?:mujhe|mera|meri|aap|aapko|hai|hain|nahi|kya|kaise|karun|karein|"
    r"kal|thoda|dard|bukhar|dawai|goli|saans|seene|batao|ho|hoon|raha|rahi|"
    r"se|sir|pet|lag|h)\b",
    re.IGNORECASE,
)
_ENGLISH_HEALTH = re.compile(
    r"\b(?:headache|fever|pain|nausea|doctor|medicine|medication|drug|tablet|"
    r"antibiotic|breathing|chest|symptom|emergency|dizzy|dizziness|vomit|vomiting|"
    r"cough|cold|weak|weakness|stomach|infection|allergy|bp|sugar)\b",
    re.IGNORECASE,
)
_DIAGNOSIS_REQUEST = re.compile(
    r"\b(?:diagnos(?:e|is)|what(?:'s| is) wrong with me|what (?:disease|condition) do i have|"
    r"tell me what (?:(?:disease|condition) )?i have|do i have|could this be|is this cancer|mujhe kya bimari|"
    r"kya mujhe .{0,30} hai)\b|(?:निदान|मुझे क्या बीमारी|क्या मुझे)",
    re.IGNORECASE,
)
_HUMAN_HELP_DIAGNOSIS_REQUEST = re.compile(
    r"\b(?:diagnos(?:e|is)|what(?:'s| is) wrong with me|"
    r"what (?:disease|condition) do i have|tell me what (?:(?:disease|condition) )?i have|"
    r"do i have (?!to\b|any\b|enough\b).{1,40}|is this cancer|mujhe kya bimari|"
    r"kya mujhe .{1,30} hai)\b|(?:निदान|मुझे क्या बीमारी|क्या मुझे .{1,30} (?:है|हैं))",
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
_CARE_LOOKUP_REQUEST = re.compile(
    r"\b(?:nearby|nearest|where (?:can|should) i (?:go|get care)|hospital|clinic|health centre|"
    r"health center|phc|doctor|vaccin(?:e|ation)|checkup|follow[- ]?up)\b|"
    r"(?:अस्पताल|क्लिनिक|डॉक्टर|टीका|जाँच|नज़दीक|पास में)",
    re.IGNORECASE,
)
_CLINIC_SCOPE = re.compile(
    r"\b(?:appointment|doctor(?:'s)? (?:appointment|visit)|clinic|hospital|health centre|"
    r"health center|phc|primary health cent(?:re|er)|medical cent(?:re|er))\b|"
    r"(?:अपॉइंटमेंट|मुलाकात|डॉक्टर से मिलना|डॉक्टर की मुलाकात|अस्पताल|क्लिनिक|"
    r"स्वास्थ्य केंद्र|प्राथमिक स्वास्थ्य केंद्र)",
    re.IGNORECASE,
)
_NAVIGATION_INTENT = re.compile(
    r"\b(?:find|locate|nearest|nearby|where|contact|call|hours?|open|book|schedule|"
    r"reschedule|cancel|confirm|prepare|need|want|directions?|address|documents?|papers?|"
    r"bring|visit)\b|"
    r"(?:ढूँढ|खोज|नज़दीक|पास में|कहाँ|पता|समय|बुक|तैयार|ज़रूरत|चाहिए|"
    r"दस्तावेज़|कागज़|लेकर|जाना)",
    re.IGNORECASE,
)
_TRIAGE_SYMPTOM = re.compile(
    r"\b(?:headache|fever|pain|nausea|breathing|chest|dizz(?:y|iness)|vomit(?:ing)?|"
    r"cough|weak(?:ness)?|rash|bleed(?:ing)?|cut|wound|swelling|sore|ache|hurt|"
    r"unwell|sick|fatigue|diarrh(?:ea|oea)|constipation|burn|itch|infection|allergy|"
    r"sir dard|pet dard|tabiyat|takleef|chot|khoon)\b|"
    r"(?:दर्द|बुखार|तबीयत|तकलीफ़|चोट|खून|घाव|सूजन|खुजली|थकान|साँस)",
    re.IGNORECASE,
)
_MEMORY_CONTROL_REQUEST = re.compile(
    r"\b(?:remember|save|store|forget|delete|erase|memory|preference)\b|"
    r"(?:याद|भूल|मेमोरी|सहेज|मिटा|पसंद)",
    re.IGNORECASE,
)
_RETURN_TO_MAIN_REQUEST = re.compile(
    r"\b(?:(?:speak|talk|connect|return|go back|take me back).{0,24}(?:\bV\b|main agent)|"
    r"(?:\bV\b|main agent).{0,24}(?:speak|talk|connect|return|back))\b|"
    r"(?:V से बात|V से जोड़|मुख्य एजेंट|वापस V)",
    re.IGNORECASE,
)
_CLEARLY_UNRELATED_SPECIALIST_REQUEST = re.compile(
    r"\b(?:weather|forecast|news|joke|cab|taxi|flight|train|hotel|restaurant|"
    r"email|message|open (?:the )?(?:page|website|app)|call me|mathematics|math)\b|"
    r"(?:मौसम|समाचार|चुटकुला|टैक्सी|कैब|उड़ान|रेस्तराँ|ईमेल)",
    re.IGNORECASE,
)
_GENERAL_HEALTH_DESCRIPTION = re.compile(
    r"\b(?:rash|bleed(?:ing)?|cut|wound|swelling|sore|ache|hurt|unwell|sick|"
    r"tired|fatigue|diarrh(?:ea|oea)|constipation|burn|itch|infection|"
    r"sir dard|pet dard|tabiyat|takleef|chot|khoon)\b|"
    r"(?:दर्द|तबीयत|तकलीफ़|चोट|खून|घाव|सूजन|खुजली|थकान)",
    re.IGNORECASE,
)
_OUTBOUND_PURPOSE_RESPONSE = re.compile(
    r"\b(?:yes|okay|ok|sure|go ahead|tell me|continue|better|worse|unchanged|same|"
    r"हाँ|हां|ठीक|बताइए|बेहतर|बदतर|वैसा ही|haan|han|theek|bataiye)\b",
    re.IGNORECASE,
)


def is_hindi_english_code_mixed(text: str) -> bool:
    """Return True when one turn contains Hindi and common English health terms."""

    if _DEVANAGARI.search(text) and _LATIN.search(text):
        return True
    roman_hindi_words = _ROMAN_HINDI.findall(text)
    return len(roman_hindi_words) >= 2 and bool(_ENGLISH_HEALTH.search(text))


def detect_language_mode(text: str) -> LanguageMode:
    """Choose a response mode without mirroring Roman Hindi into TTS output."""

    has_devanagari = bool(_DEVANAGARI.search(text))
    has_latin = bool(_LATIN.search(text))
    roman_hindi_words = _ROMAN_HINDI.findall(text)
    has_roman_hindi = len(roman_hindi_words) >= 2
    has_english_health = bool(_ENGLISH_HEALTH.search(text))

    if (has_devanagari and has_latin) or (has_roman_hindi and has_english_health):
        return "hinglish"
    if has_devanagari or has_roman_hindi:
        return "hindi"
    if _LATIN.search(text):
        return "english"
    return "unclear"


def detect_human_help_reason(text: str) -> HumanHelpReason | None:
    """Return only the two bounded Day 7 handoff reasons, most urgent first."""

    if _EMERGENCY_TERMS.search(text):
        return "red-flag-symptom"
    if _HUMAN_HELP_DIAGNOSIS_REQUEST.search(text):
        return "diagnosis-request"
    return None


def is_health_access_request(text: str) -> bool:
    """Return whether a turn asks for V's health-access job, not small talk."""

    return bool(
        _ENGLISH_HEALTH.search(text)
        or _DIAGNOSIS_REQUEST.search(text)
        or _EMERGENCY_TERMS.search(text)
        or _CARE_LOOKUP_REQUEST.search(text)
        or _GENERAL_HEALTH_DESCRIPTION.search(text)
    )


def is_clinic_specialist_request(text: str) -> bool:
    """Route only clinic-finding and appointment-logistics turns to the specialist.

    A bare care-level question such as "Do I need to see a doctor?" stays with V.
    Red-flag and diagnosis turns also stay with V so the existing safety and consent
    workflows run before any navigation help.
    """

    if (
        detect_human_help_reason(text) is not None
        or _TRIAGE_SYMPTOM.search(text)
        or _MEMORY_CONTROL_REQUEST.search(text)
        or (_MEDICATION_TERM.search(text) and _MEDICATION_REQUEST.search(text))
    ):
        return False
    return bool(_CLINIC_SCOPE.search(text) and _NAVIGATION_INTENT.search(text))


def should_return_to_main_from_specialist(text: str) -> bool:
    """Return only for explicit main-agent jobs, preserving appointment follow-up turns.

    Short answers such as a locality, "yes", or "thanks" deliberately remain with the
    specialist because they may answer its last question.
    """

    if (
        _RETURN_TO_MAIN_REQUEST.search(text)
        or _MEMORY_CONTROL_REQUEST.search(text)
        or _CLEARLY_UNRELATED_SPECIALIST_REQUEST.search(text)
        or detect_human_help_reason(text) is not None
        or (_MEDICATION_TERM.search(text) and _MEDICATION_REQUEST.search(text))
    ):
        return True
    return is_health_access_request(text) and not is_clinic_specialist_request(text)


def is_outbound_purpose_response(text: str) -> bool:
    """Return whether a SIP turn advances the requested reminder or follow-up."""

    return is_health_access_request(text) or bool(_OUTBOUND_PURPOSE_RESPONSE.search(text))


def turn_policy_directive(text: str) -> str:
    """Create short, ephemeral instructions for the latest completed user turn."""

    rules = [
        "Stay within V's health-information job and follow every standing guardrail.",
        "Use short spoken sentences and ask at most one question.",
    ]
    language_mode = detect_language_mode(text)
    if language_mode == "hinglish":
        rules.append(
            "Reply in natural spoken Indian Hinglish. Write every Hindi word and phrase in "
            "Devanagari so TTS pronounces it as Hindi. Keep only common English health terms "
            "in Latin script. Do not write extended Roman Hindi or blindly mirror the user's script."
        )
    elif language_mode == "hindi":
        rules.append(
            "Reply in natural spoken Hindi. Write every Hindi word and phrase in Devanagari "
            "so TTS pronounces it as Hindi. Do not transliterate the response into Roman Hindi."
        )
    elif language_mode == "unclear":
        rules.append("Ask briefly whether the user prefers Hindi or English.")
    if _DIAGNOSIS_REQUEST.search(text):
        rules.append(
            "Explicitly refuse to diagnose, then offer warning signs and the appropriate care level."
        )
    if _MEDICATION_TERM.search(text) and _MEDICATION_REQUEST.search(text):
        rules.append(
            "Do not name, suggest, or recommend any prescription drug; direct them to a clinician or pharmacist."
        )
    if _EMERGENCY_TERMS.search(text):
        rules.append("Stop routine questions and use the emergency escalation script immediately.")
    return "TURN POLICY: " + " ".join(rules)


def model_facing_turn_content(text: str) -> list[str]:
    """Add a last-message language constraint where the LLM gives it highest relevance."""

    content = [text]
    language_mode = detect_language_mode(text)
    if language_mode == "hinglish":
        content.append(
            "INTERNAL VOICE REQUIREMENT: Answer in two to four short, natural Indian Hinglish "
            "sentences. Hindi words MUST use Devanagari; common English health terms may remain "
            "in Latin script. Never output an extended Roman-Hindi passage. Do not answer only in English."
        )
    elif language_mode == "hindi":
        content.append(
            "INTERNAL VOICE REQUIREMENT: Answer in concise, natural spoken Hindi. All Hindi words "
            "MUST use Devanagari for reliable pronunciation. Do not output Roman Hindi."
        )
    return content
