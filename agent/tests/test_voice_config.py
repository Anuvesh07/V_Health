import ast
from pathlib import Path

from voice_config import (
    MURF_MIN_SENTENCE_LEN,
    MURF_MODEL,
    MURF_SPECIALIST_STYLE,
    MURF_SPECIALIST_VOICE,
    MURF_STYLE,
    MURF_TEXT_PACING,
    MURF_VOICE,
    STT_LANGUAGE,
    STT_MODEL,
    VOICE_CONFIG_VERSION,
)


def test_hindi_capable_provider_configuration() -> None:
    assert VOICE_CONFIG_VERSION == "multilingual-specialist-voice-v4"
    assert STT_MODEL == "deepgram/nova-3"
    assert STT_LANGUAGE == "multi"
    assert MURF_VOICE == "Anisha"
    assert MURF_SPECIALIST_VOICE == "Samar"
    assert MURF_SPECIALIST_STYLE == "Conversational"
    assert MURF_MODEL == "falcon-2"
    assert MURF_STYLE == "Conversation"
    assert MURF_MIN_SENTENCE_LEN == 2
    assert MURF_TEXT_PACING is True


def test_murf_tts_does_not_force_a_locale() -> None:
    source = (Path(__file__).parents[1] / "src" / "agent.py").read_text(encoding="utf-8")
    tree = ast.parse(source)
    murf_calls = [
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and node.func.attr == "TTS"
    ]

    assert murf_calls, "Expected a Murf TTS configuration"
    assert all(keyword.arg != "locale" for call in murf_calls for keyword in call.keywords)
