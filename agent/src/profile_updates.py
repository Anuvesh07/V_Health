import re
from typing import NamedTuple

from memory import CallerMemory, MemoryProposal


class ProfileUpdate(NamedTuple):
    language_preference: str | None = None
    age_band: str | None = None
    name: str | None = None


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().casefold())


def detect_profile_update(text: str, current: CallerMemory | None) -> MemoryProposal | None:
    if current is None:
        return None

    normalized = _normalize(text)
    if not any(
        keyword in normalized
        for keyword in [
            "language",
            "preference",
            "prefer",
            "age",
            "age band",
            "change my name",
            "call me",
            "name",
            "baat karo",
            "बात करो",
        ]
    ):
        return None

    language: str | None = None
    age_band: str | None = None
    name: str | None = None

    if any(
        keyword in normalized
        for keyword in ["language", "preference", "prefer", "baat karo", "बात करो"]
    ):
        if "hindi" in normalized or "हिंदी" in normalized or "हिन्दी" in normalized:
            language = "hindi"
        elif "hinglish" in normalized:
            language = "hinglish"
        elif "english" in normalized or "अंग्रेजी" in normalized or "अंग्रेज़ी" in normalized:
            language = "english"

    if "age band" in normalized or "age" in normalized:
        if "older" in normalized or "older-adult" in normalized:
            age_band = "older-adult"
        elif "adult" in normalized:
            age_band = "adult"
        elif "child" in normalized:
            age_band = "child"
        elif "teen" in normalized:
            age_band = "teen"
        elif "unknown" in normalized:
            age_band = "unknown"

    if ("name" in normalized or "call me" in normalized) and current.name:
        name_match = re.search(
            r"(?:my name is|name is|call me|i am|i'm)\s+([a-zA-Z][a-zA-Z\s'-]{0,40})",
            text,
            re.IGNORECASE,
        )
        if name_match:
            name = name_match.group(1).strip()

    if language is None and age_band is None and name is None:
        return None

    return MemoryProposal.create(
        name=name if name is not None else current.name,
        language_preference=language if language is not None else current.language_preference,
        age_band=age_band if age_band is not None else current.age_band,
        ongoing_conditions=current.ongoing_conditions,
        previous_triage_outcome=current.previous_triage_outcome,
    )
