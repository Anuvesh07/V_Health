"""Provider settings shared by the live agent and voice QA fixtures."""

VOICE_CONFIG_VERSION = "multilingual-anisha-v3-consent-memory"

STT_MODEL = "deepgram/nova-3"
STT_LANGUAGE = "multi"

LLM_MODEL = "google/gemma-4-31b-it"

MURF_VOICE = "Anisha"
MURF_STYLE = "Conversation"
MURF_MODEL = "falcon-2"
MURF_SAMPLE_RATE = 24_000
MURF_MIN_SENTENCE_LEN = 2
MURF_TEXT_PACING = True
