"""Provider settings shared by the live agent and voice QA fixtures."""

import os

VOICE_CONFIG_VERSION = "multilingual-specialist-voice-v4"

STT_MODEL = "deepgram/nova-3"
STT_LANGUAGE = "multi"

LLM_MODEL = "google/gemma-4-31b-it"

MURF_VOICE = os.getenv("MURF_VOICE", "Anisha").strip() or "Anisha"
MURF_STYLE = os.getenv("MURF_STYLE", "Conversation").strip() or "Conversation"
MURF_SPECIALIST_VOICE = (
    os.getenv("MURF_SPECIALIST_VOICE", "Samar").strip() or "Samar"
)
MURF_SPECIALIST_STYLE = (
    os.getenv("MURF_SPECIALIST_STYLE", "Conversational").strip()
    or "Conversational"
)
MURF_MODEL = "falcon-2"
MURF_SAMPLE_RATE = 24_000
MURF_MIN_SENTENCE_LEN = 2
MURF_TEXT_PACING = True
