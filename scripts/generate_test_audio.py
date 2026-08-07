"""Generate a deterministic microphone fixture through the configured Murf API."""

import argparse
import asyncio
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "agent" / "src"))

from dotenv import load_dotenv
from livekit.agents import tokenize
from livekit.agents.utils import http_context
from livekit.plugins import murf
from voice_config import (
    MURF_MIN_SENTENCE_LEN,
    MURF_MODEL,
    MURF_SAMPLE_RATE,
    MURF_STYLE,
    MURF_TEXT_PACING,
    MURF_VOICE,
)


async def generate(text: str, output: Path) -> None:
    load_dotenv(ROOT / "agent" / ".env.local")
    pcm = bytearray()
    async with http_context.open():
        tts = murf.TTS(
            voice=MURF_VOICE,
            style=MURF_STYLE,
            model=MURF_MODEL,
            sample_rate=MURF_SAMPLE_RATE,
            tokenizer=tokenize.basic.SentenceTokenizer(
                min_sentence_len=MURF_MIN_SENTENCE_LEN
            ),
            text_pacing=MURF_TEXT_PACING,
        )
        try:
            async for audio in tts.synthesize(text):
                pcm.extend(bytes(audio.frame.data))
        finally:
            await tts.aclose()

    output.parent.mkdir(parents=True, exist_ok=True)
    # Chrome starts the fixture when getUserMedia opens. Give LiveKit and the
    # dispatched worker time to join before the spoken portion begins.
    leading_silence = bytes(MURF_SAMPLE_RATE * 2 * 12)
    trailing_silence = bytes(MURF_SAMPLE_RATE * 2)
    with wave.open(str(output), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(MURF_SAMPLE_RATE)
        wav.writeframes(leading_silence + pcm + trailing_silence)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--text",
        default="I have had a headache since yesterday. What should I do?",
    )
    args = parser.parse_args()
    asyncio.run(generate(args.text, args.output.resolve()))


if __name__ == "__main__":
    main()
