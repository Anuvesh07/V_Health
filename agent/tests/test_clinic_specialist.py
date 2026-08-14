import json
from types import SimpleNamespace

import pytest
from livekit.agents import Agent, ChatContext

from agent import VHealthAgent, returning_caller_greeting
from clinic_specialist import (
    CLINIC_SPECIALIST_PROMPT,
    ClinicAppointmentAgent,
    clinic_handoff_announcement,
    latest_user_text,
    main_return_announcement,
    transfer_chat_context,
)
from facility_lookup import FacilityLookupError, FacilityLookupResult, HealthFacility
from human_help import build_proposal
from memory import CallerMemory, MemoryUnavailableError, utc_now


class FakeSpeech:
    interrupted = False

    def __await__(self):
        async def done():
            return self

        return done().__await__()

    def exception(self):
        return None


class FakeSession:
    def __init__(self) -> None:
        self.spoken: list[tuple[str, bool]] = []
        self.generated: list[dict[str, object]] = []

    def say(self, text: str, *, allow_interruptions: bool):
        self.spoken.append((text, allow_interruptions))
        return FakeSpeech()

    def generate_reply(self, **kwargs):
        self.generated.append(kwargs)
        return FakeSpeech()


class FakeHumanHelp:
    def __init__(self) -> None:
        self.staged: list[tuple[str, str, str | None]] = []
        self.armed = 0
        self.cancelled = 0
        self.pending = None

    async def stage(self, reason, language, caller_name):
        self.staged.append((reason, language, caller_name))
        return build_proposal(
            subject_id="subject-test",
            reason=reason,
            language=language,
            caller_name=caller_name,
        )

    async def arm_pending(self) -> None:
        self.armed += 1

    async def cancel_pending(self) -> None:
        self.cancelled += 1


class FakeAnalytics:
    def __init__(self) -> None:
        self.turns: list[tuple[str, bool]] = []

    def observe_user_turn(self, text: str, *, guidance_eligible: bool) -> None:
        self.turns.append((text, guidance_eligible))

    def mark_failure(self, _reason: str) -> None:
        return None

    def mark_success(self, _reason: str) -> None:
        return None


class UnavailableGreetingMemory:
    current = None
    pending = None

    def __init__(self) -> None:
        self.statuses: list[str] = []

    async def lookup(self):
        raise MemoryUnavailableError("database unavailable")

    async def publish_status(self, status: str) -> None:
        self.statuses.append(status)


class FakeFacilityFinder:
    def __init__(self, result: FacilityLookupResult | Exception) -> None:
        self.result = result

    async def find(self, _location: str, _facility_type: str):
        if isinstance(self.result, Exception):
            raise self.result
        return self.result

def tool_names(agent: Agent) -> set[str]:
    return {tool.info.name for tool in agent.tools}


def context_with_request(text: str) -> ChatContext:
    context = ChatContext.empty()
    context.add_message(role="system", content="MAIN AGENT PRIVATE INSTRUCTIONS")
    context.add_message(role="assistant", content="How can I help?")
    context.add_message(role="user", content=text)
    return context


def attach_session(agent: Agent, session: FakeSession) -> None:
    agent._activity = SimpleNamespace(session=session)  # type: ignore[attr-defined]


def make_specialist(context: ChatContext, **overrides) -> ClinicAppointmentAgent:
    values = {
        "chat_ctx": context,
        "facility_finder": None,
        "publish_facilities": None,
        "analytics": None,
        "main_agent_factory": lambda chat_ctx: VHealthAgent(
            chat_ctx=chat_ctx,
            resume_from_specialist=True,
        ),
        "publish_agent_role": None,
    }
    values.update(overrides)
    return ClinicAppointmentAgent(**values)


def test_main_and_specialist_expose_different_narrow_tool_interfaces() -> None:
    main = VHealthAgent()
    specialist = make_specialist(context_with_request("Find a clinic in Pune"))

    assert "handoff_to_clinic_specialist" in tool_names(main)
    assert "find_nearby_health_facilities" not in tool_names(main)
    assert tool_names(specialist) == {
        "find_nearby_health_facilities",
        "return_to_main_agent",
    }
    assert "caller memory" not in CLINIC_SPECIALIST_PROMPT.lower()
    assert "cannot book" in CLINIC_SPECIALIST_PROMPT.lower()


def test_transfer_context_keeps_recent_request_but_removes_old_instructions() -> None:
    original = context_with_request("Find a clinic near Baner, Pune")

    copied = transfer_chat_context(original)

    assert latest_user_text(copied) == "Find a clinic near Baner, Pune"
    assert "MAIN AGENT PRIVATE INSTRUCTIONS" not in str(copied.to_dict())


@pytest.mark.asyncio
async def test_main_handoff_announces_then_returns_specialist_with_context() -> None:
    context = context_with_request("Find a clinic near Baner, Pune")
    captured: dict[str, object] = {}

    def specialist_factory(**kwargs):
        captured.update(kwargs)
        return make_specialist(kwargs["chat_ctx"])

    main = VHealthAgent(chat_ctx=context, clinic_specialist_factory=specialist_factory)
    session = FakeSession()
    attach_session(main, session)

    result = await VHealthAgent.handoff_to_clinic_specialist._func(main)

    specialist, status = result
    assert isinstance(specialist, ClinicAppointmentAgent)
    assert status == "Transferring to the clinic and appointment specialist."
    assert session.spoken == [("I'll connect you to our clinic and appointment specialist.", False)]
    assert latest_user_text(captured["chat_ctx"]) == "Find a clinic near Baner, Pune"


@pytest.mark.asyncio
async def test_failed_handoff_keeps_main_active_and_speaks_honest_fallback() -> None:
    def unavailable_specialist(**_kwargs):
        raise RuntimeError("specialist failed")

    main = VHealthAgent(
        chat_ctx=context_with_request("Book a clinic appointment"),
        clinic_specialist_factory=unavailable_specialist,
    )
    session = FakeSession()
    attach_session(main, session)

    result = json.loads(await VHealthAgent.handoff_to_clinic_specialist._func(main))

    assert result["status"] == "unavailable"
    assert "do not claim the specialist is active" in result["instruction"]
    assert "specialist is unavailable" in session.spoken[0][0]


@pytest.mark.asyncio
async def test_failed_main_handoff_uses_the_callers_native_script() -> None:
    def unavailable_specialist(**_kwargs):
        raise RuntimeError("specialist failed")

    main = VHealthAgent(
        chat_ctx=context_with_request("मुझे नज़दीकी क्लिनिक ढूँढना है"),
        clinic_specialist_factory=unavailable_specialist,
    )
    session = FakeSession()
    attach_session(main, session)

    result = json.loads(await VHealthAgent.handoff_to_clinic_specialist._func(main))

    assert result["status"] == "unavailable"
    assert "क्लिनिक विशेषज्ञ अभी उपलब्ध नहीं है" in session.spoken[0][0]


@pytest.mark.asyncio
async def test_specialist_introduces_itself_and_continues_without_repetition() -> None:
    roles: list[str] = []
    voices: list[tuple[str, str]] = []

    async def publish_role(role: str) -> None:
        roles.append(role)

    specialist = make_specialist(
        context_with_request("What documents should I bring to my appointment?"),
        publish_agent_role=publish_role,
        select_voice=lambda voice, style: voices.append((voice, style)),
    )
    session = FakeSession()
    attach_session(specialist, session)

    await specialist.on_enter()

    assert roles == ["clinic-specialist"]
    assert voices == [("Samar", "Conversational")]
    assert "heard the request" in str(session.generated[0]["instructions"])
    assert "without asking the caller to repeat" in str(session.generated[0]["instructions"])


@pytest.mark.asyncio
async def test_main_agent_restores_its_voice_after_a_specialist_return() -> None:
    voices: list[tuple[str, str]] = []
    main = VHealthAgent(
        select_voice=lambda voice, style: voices.append((voice, style)),
    )
    session = FakeSession()
    attach_session(main, session)

    await main.on_enter()

    assert voices == [("Anisha", "Conversation")]


@pytest.mark.asyncio
async def test_unavailable_memory_uses_normal_greeting_without_model_apology() -> None:
    memory = UnavailableGreetingMemory()
    main = VHealthAgent(memory=memory)  # type: ignore[arg-type]
    session = FakeSession()
    attach_session(main, session)

    await main.on_enter()

    assert memory.statuses == ["unavailable"]
    assert session.generated == []
    assert len(session.spoken) == 1
    assert "health information companion" in session.spoken[0][0]
    assert "memory" not in session.spoken[0][0].casefold()
    assert "apolog" not in session.spoken[0][0].casefold()


def test_returning_greeting_exposes_only_name_language_and_prior_care_level() -> None:
    now = utc_now()
    recalled = CallerMemory(
        name="Asha",
        language_preference="english",
        age_band="adult",
        ongoing_conditions=("diabetes",),
        previous_triage_outcome="clinic-soon",
        consented_at=now,
        last_interaction_at=now,
    )

    greeting = returning_caller_greeting(recalled)

    assert greeting == (
        "Welcome back, Asha. Last time, the saved care level was clinic soon. "
        "How are you today?"
    )
    assert "diabetes" not in greeting


@pytest.mark.asyncio
async def test_specialist_can_announce_and_return_to_main_with_context() -> None:
    context = context_with_request("I have a headache now")
    received: list[ChatContext] = []

    def main_factory(chat_ctx: ChatContext) -> Agent:
        received.append(chat_ctx)
        return VHealthAgent(chat_ctx=chat_ctx, resume_from_specialist=True)

    specialist = make_specialist(context, main_agent_factory=main_factory)
    session = FakeSession()
    attach_session(specialist, session)

    result = await ClinicAppointmentAgent.return_to_main_agent._func(specialist)

    main, status = result
    assert isinstance(main, VHealthAgent)
    assert main.resume_from_specialist is True
    assert latest_user_text(received[0]) == "I have a headache now"
    assert status == "Returning the conversation to V."
    assert session.spoken == [("This needs V's main health guidance. I'll connect you back to V.", False)]


@pytest.mark.asyncio
async def test_specialist_speaks_emergency_action_before_return_and_safe_failure() -> None:
    context = context_with_request("मुझे साँस नहीं आ रही")

    def unavailable_main(_chat_ctx: ChatContext) -> Agent:
        raise RuntimeError("main unavailable")

    specialist = make_specialist(context, main_agent_factory=unavailable_main)
    session = FakeSession()
    attach_session(specialist, session)
    turn = ChatContext.empty()
    message = turn.add_message(role="user", content="मुझे साँस नहीं आ रही")

    await specialist.on_user_turn_completed(turn, message)
    result = json.loads(await ClinicAppointmentAgent.return_to_main_agent._func(specialist))

    assert result["status"] == "unavailable"
    assert "आपात स्थिति" in session.spoken[0][0]
    assert "इंतज़ार न करें" in session.spoken[0][0]
    assert "आपातकालीन सेवाओं" in session.spoken[1][0]
    assert "इंतज़ार न करें" in session.spoken[1][0]
    assert session.spoken[0][1] is False


@pytest.mark.asyncio
async def test_returned_red_flag_still_runs_main_human_help_disclosure() -> None:
    human_help = FakeHumanHelp()
    main = VHealthAgent(
        chat_ctx=context_with_request("I cannot breathe"),
        human_help=human_help,
        resume_from_specialist=True,
    )
    session = FakeSession()
    attach_session(main, session)

    await main.on_enter()

    assert human_help.staged == [("red-flag-symptom", "english", None)]
    assert human_help.armed == 1
    assert human_help.cancelled == 0
    assert "Call your local emergency number" in session.spoken[0][0]
    assert "Do I have permission?" in session.spoken[0][0]
    assert session.generated == []


@pytest.mark.asyncio
async def test_main_turn_adds_handoff_directive_only_for_specialist_request() -> None:
    main = VHealthAgent()
    clinic_turn = ChatContext.empty()
    clinic_message = clinic_turn.add_message(
        role="user",
        content="Find a clinic near Indiranagar, Bengaluru",
    )
    clinic_reply_context = ChatContext.empty()
    await main.on_user_turn_completed(clinic_reply_context, clinic_message)
    assert "Call handoff_to_clinic_specialist now" in str(clinic_reply_context.to_dict())

    normal_turn = ChatContext.empty()
    normal_message = normal_turn.add_message(role="user", content="I have a mild headache")
    normal_reply_context = ChatContext.empty()
    await main.on_user_turn_completed(normal_reply_context, normal_message)
    assert "handoff_to_clinic_specialist" not in str(normal_reply_context.to_dict())


@pytest.mark.asyncio
async def test_specialist_updates_analytics_for_each_current_turn() -> None:
    analytics = FakeAnalytics()
    specialist = make_specialist(
        context_with_request("Find a clinic in Pune"),
        analytics=analytics,
    )
    health_turn = ChatContext.empty()
    health_message = health_turn.add_message(role="user", content="I have a headache")
    await specialist.on_user_turn_completed(ChatContext.empty(), health_message)
    small_talk = ChatContext.empty()
    small_talk_message = small_talk.add_message(role="user", content="thanks")
    await specialist.on_user_turn_completed(ChatContext.empty(), small_talk_message)
    appointment_turn = ChatContext.empty()
    appointment_message = appointment_turn.add_message(
        role="user",
        content="Help me prepare for tomorrow's doctor visit",
    )
    await specialist.on_user_turn_completed(ChatContext.empty(), appointment_message)

    assert analytics.turns == [
        ("I have a headache", True),
        ("thanks", False),
        ("Help me prepare for tomorrow's doctor visit", True),
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "user_request",
    (
        "I want to speak with V",
        "Forget what you remember about me",
        "What is the weather today?",
    ),
)
async def test_specialist_deterministically_directs_out_of_scope_turns_back(
    user_request: str,
) -> None:
    specialist = make_specialist(context_with_request(user_request))
    message = ChatContext.empty().add_message(role="user", content=user_request)
    reply_context = ChatContext.empty()

    await specialist.on_user_turn_completed(reply_context, message)

    assert "Call return_to_main_agent now" in str(reply_context.to_dict())


@pytest.mark.asyncio
async def test_main_marks_appointment_only_turn_as_analytics_eligible() -> None:
    analytics = FakeAnalytics()
    main = VHealthAgent(analytics=analytics)
    turn = ChatContext.empty()
    message = turn.add_message(
        role="user",
        content="Help me prepare for tomorrow's doctor visit",
    )

    await main.on_user_turn_completed(ChatContext.empty(), message)

    assert analytics.turns == [("Help me prepare for tomorrow's doctor visit", True)]


@pytest.mark.asyncio
async def test_hindi_facility_tool_localizes_unavailable_and_no_results_paths() -> None:
    request = "पुणे में नज़दीकी क्लिनिक ढूँढिए"
    unavailable = make_specialist(context_with_request(request), facility_finder=None)
    unavailable_session = FakeSession()
    attach_session(unavailable, unavailable_session)
    await ClinicAppointmentAgent.find_nearby_health_facilities._func(
        unavailable,
        "पुणे",
        "clinic",
    )
    assert "लाइव सूची" in unavailable_session.spoken[0][0]

    empty_result = FacilityLookupResult(
        query_location="पुणे",
        resolved_location="Pune, Maharashtra, India",
        checked_at="2026-08-14T10:00:00+00:00",
        source="OpenStreetMap via Nominatim and Overpass",
        facilities=(),
    )
    no_results = make_specialist(
        context_with_request(request),
        facility_finder=FakeFacilityFinder(empty_result),
    )
    no_results_session = FakeSession()
    attach_session(no_results, no_results_session)
    await ClinicAppointmentAgent.find_nearby_health_facilities._func(
        no_results,
        "पुणे",
        "clinic",
    )
    assert "स्वास्थ्य केंद्रों की लाइव सूची" in no_results_session.spoken[0][0]
    assert "कोई नज़दीकी स्वास्थ्य केंद्र नहीं मिला" in no_results_session.spoken[1][0]


@pytest.mark.asyncio
async def test_hindi_facility_tool_localizes_results_and_source_failure() -> None:
    request = "पुणे में नज़दीकी क्लिनिक ढूँढिए"
    result = FacilityLookupResult(
        query_location="पुणे",
        resolved_location="Pune, Maharashtra, India",
        checked_at="2026-08-14T10:00:00+00:00",
        source="OpenStreetMap via Nominatim and Overpass",
        facilities=(
            HealthFacility(
                name="City Care Clinic",
                kind="clinic",
                address="Pune",
                distance_km=1.2,
                latitude=18.5,
                longitude=73.8,
                last_updated_at=None,
            ),
        ),
    )
    available = make_specialist(
        context_with_request(request),
        facility_finder=FakeFacilityFinder(result),
    )
    available_session = FakeSession()
    attach_session(available, available_session)
    await ClinicAppointmentAgent.find_nearby_health_facilities._func(
        available,
        "पुणे",
        "clinic",
    )
    assert "नज़दीकी सूचियाँ हैं" in available_session.spoken[1][0]
    assert "लगभग 1.2 किलोमीटर दूर" in available_session.spoken[1][0]

    failed = make_specialist(
        context_with_request(request),
        facility_finder=FakeFacilityFinder(FacilityLookupError("provider details")),
    )
    failed_session = FakeSession()
    attach_session(failed, failed_session)
    await ClinicAppointmentAgent.find_nearby_health_facilities._func(
        failed,
        "पुणे",
        "clinic",
    )
    assert "लाइव सूची तक नहीं पहुँच पा रही" in failed_session.spoken[1][0]
    assert "provider details" not in failed_session.spoken[1][0]


def test_handoff_announcements_follow_native_hindi_script() -> None:
    context = context_with_request("मेरे पास नज़दीकी क्लिनिक कहाँ है?")
    assert "जोड़ रही हूँ" in clinic_handoff_announcement(context)
    assert "वापस V" in main_return_announcement(context)
