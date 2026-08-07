import asyncio
import logging
from pathlib import Path

from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    ChatContext,
    ChatMessage,
    ErrorEvent,
    JobContext,
    JobProcess,
    ModelSettings,
    TurnHandlingOptions,
    cli,
    inference,
    llm,
    room_io,
    tokenize,
)
from livekit.plugins import murf, silero

from policy import (
    is_hindi_english_code_mixed,
    model_facing_turn_content,
    needs_hinglish_frame,
    turn_policy_directive,
)
from prompt import GREETING, SYSTEM_PROMPT
from voice_config import (
    LLM_MODEL,
    MURF_MIN_SENTENCE_LEN,
    MURF_MODEL,
    MURF_SAMPLE_RATE,
    MURF_STYLE,
    MURF_TEXT_PACING,
    MURF_VOICE,
    STT_LANGUAGE,
    STT_MODEL,
    VOICE_CONFIG_VERSION,
)

load_dotenv(Path(__file__).resolve().parents[1] / ".env.local")
logger = logging.getLogger("v-health")


class VHealthAgent(Agent):
    """The narrow agent interface; safety and conversation policy stay in prompt.py."""

    def __init__(self) -> None:
        super().__init__(instructions=SYSTEM_PROMPT)
        self._hinglish_frame = False

    async def on_enter(self) -> None:
        await self.session.say(GREETING, allow_interruptions=True)

    async def on_user_turn_completed(
        self, turn_ctx: ChatContext, new_message: ChatMessage
    ) -> None:
        text = new_message.text_content or ""
        directive = turn_policy_directive(text)
        self._hinglish_frame = needs_hinglish_frame(text)
        new_message.content = model_facing_turn_content(text)
        # Messages added to turn_ctx here apply only to this reply. This keeps
        # turn-specific language and safety guidance out of conversation history.
        turn_ctx.add_message(role="system", content=directive)
        logger.info(
            "user turn policy applied",
            extra={
                "code_mixed": is_hindi_english_code_mixed(text),
                "text_length": len(text),
            },
        )

    async def llm_node(
        self,
        chat_ctx: ChatContext,
        tools: list[llm.Tool],
        model_settings: ModelSettings,
    ):
        hinglish_frame = self._hinglish_frame
        if hinglish_frame:
            yield "Samajh rahi hoon. "
        async for chunk in Agent.default.llm_node(self, chat_ctx, tools, model_settings):
            yield chunk
        if hinglish_frame:
            yield " Yeh general health information hai, diagnosis nahi."


server = AgentServer()


def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


@server.rtc_session(agent_name="v-health")
async def entrypoint(ctx: JobContext) -> None:
    ctx.log_context_fields = {"room": ctx.room.name, "agent": "v-health"}

    session = AgentSession(
        # LiveKit Inference uses the linked Cloud project, so Deepgram and
        # Google provider keys are not required in this app.
        stt=inference.STT(model=STT_MODEL, language=STT_LANGUAGE),
        llm=inference.LLM(model=LLM_MODEL),
        tts=murf.TTS(
            voice=MURF_VOICE,
            style=MURF_STYLE,
            model=MURF_MODEL,
            sample_rate=MURF_SAMPLE_RATE,
            tokenizer=tokenize.basic.SentenceTokenizer(
                min_sentence_len=MURF_MIN_SENTENCE_LEN
            ),
            text_pacing=MURF_TEXT_PACING,
        ),
        vad=ctx.proc.userdata["vad"],
        turn_handling=TurnHandlingOptions(turn_detection=inference.TurnDetector()),
        # The completed-turn hook sets language and safety policy before the
        # LLM starts. This trades a small latency gain for deterministic rules.
        preemptive_generation=False,
        resume_false_interruption=True,
        false_interruption_timeout=1.0,
    )

    provider_error_stage: str | None = None

    async def publish_provider_error(stage: str, detail: str) -> None:
        if ctx.room.isconnected():
            await ctx.room.local_participant.set_attributes(
                {"v.pipeline.error.stage": stage, "v.pipeline.error.detail": detail}
            )

    async def clear_provider_error() -> None:
        if ctx.room.isconnected():
            await ctx.room.local_participant.set_attributes(
                {"v.pipeline.error.stage": "", "v.pipeline.error.detail": ""}
            )

    @session.on("error")
    def on_provider_error(event: ErrorEvent) -> None:
        nonlocal provider_error_stage
        if getattr(event.error, "recoverable", False):
            logger.warning("recoverable voice provider error; LiveKit will retry", extra={"error": repr(event.error)})
            return
        error_type = getattr(event.error, "type", "provider_error")
        stage = {"stt_error": "stt", "llm_error": "ai", "tts_error": "tts"}.get(
            error_type, "ai"
        )
        provider_error_stage = stage
        detail = f"{stage.upper()} provider failed. Check the agent logs and retry."
        logger.error("voice provider error", extra={"stage": stage, "error": repr(event.error)})
        asyncio.create_task(publish_provider_error(stage, detail))

    @session.on("user_input_transcribed")
    def on_transcription_recovered(event) -> None:
        nonlocal provider_error_stage
        if event.is_final and provider_error_stage == "stt":
            provider_error_stage = None
            asyncio.create_task(clear_provider_error())

    @session.on("agent_state_changed")
    def on_generation_recovered(event) -> None:
        nonlocal provider_error_stage
        recovered = (provider_error_stage == "ai" and event.new_state in {"speaking", "listening"}) or (
            provider_error_stage == "tts" and event.new_state == "speaking"
        )
        if recovered:
            provider_error_stage = None
            asyncio.create_task(clear_provider_error())

    await session.start(
        agent=VHealthAgent(),
        room=ctx.room,
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(),
        ),
    )
    await ctx.room.local_participant.set_attributes(
        {
            "v.pipeline.config.version": VOICE_CONFIG_VERSION,
            "v.pipeline.stt.language": STT_LANGUAGE,
            "v.pipeline.tts.voice": MURF_VOICE,
        }
    )
    logger.info(
        "multilingual voice pipeline ready: microphone -> Nova-3 multi -> "
        "Gemma -> Murf Falcon 2 Anisha (automatic locale)"
    )


if __name__ == "__main__":
    cli.run_app(server)
