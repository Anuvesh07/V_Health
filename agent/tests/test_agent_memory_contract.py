import ast
from pathlib import Path

SOURCE = (Path(__file__).resolve().parents[1] / "src" / "agent.py").read_text(encoding="utf-8")
SPECIALIST_SOURCE = (Path(__file__).resolve().parents[1] / "src" / "clinic_specialist.py").read_text(
    encoding="utf-8"
)


def test_main_and_specialist_register_different_tools():
    tree = ast.parse(SOURCE)
    decorated = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        if any(
            isinstance(decorator, ast.Name) and decorator.id == "function_tool"
            for decorator in node.decorator_list
        ):
            decorated.append(node.name)
    assert sorted(decorated) == [
        "create_escalation",
        "forget_caller_memory",
        "handoff_to_clinic_specialist",
        "lookup_caller_memory",
        "save_caller_memory",
    ]
    specialist_tree = ast.parse(SPECIALIST_SOURCE)
    specialist_tools = sorted(
        node.name
        for node in ast.walk(specialist_tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and any(
            isinstance(decorator, ast.Name) and decorator.id == "function_tool"
            for decorator in node.decorator_list
        )
    )
    assert specialist_tools == ["find_nearby_health_facilities", "return_to_main_agent"]


def test_human_help_tool_accepts_no_model_authored_summary_or_identity():
    tree = ast.parse(SOURCE)
    tool = next(
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.AsyncFunctionDef) and node.name == "create_escalation"
    )
    assert [argument.arg for argument in tool.args.args] == ["self"]


def test_affirmative_human_help_consent_invokes_the_tool_deterministically_once():
    assert "result = await self.create_escalation()" in SOURCE
    assert "Do not call the tool again" in SOURCE


def test_human_help_store_is_retried_after_a_transient_prewarm_failure():
    assert 'help_store = ctx.proc.userdata.get("human_help_store")' in SOURCE
    retry_branch = SOURCE.split(
        'help_store = ctx.proc.userdata.get("human_help_store")', 1
    )[1].split("human_help_session = HumanHelpSession", 1)[0]
    assert "if help_store is None:" in retry_branch
    assert "MongoHumanHelpStore.from_environment()" in retry_branch
    assert 'ctx.proc.userdata["human_help_store"] = help_store' in retry_branch


def test_call_analytics_records_on_shutdown_and_browser_disconnect():
    assert "ctx.add_shutdown_callback(analytics_session.finalize)" in SOURCE
    assert 'analytics_session.finalize("browser participant disconnected")' in SOURCE
    assert '@session.on("speech_created")' in SOURCE
    assert 'if event.source != "generate_reply":' in SOURCE
    assert "exception=speech_handle.exception()" in SOURCE


def test_intermediate_tool_and_consent_speech_cannot_mark_analytics_success():
    speech_handler = SOURCE.split('@session.on("speech_created")', 1)[1].split(
        "suppression_store:", 1
    )[0]
    assert 'event.source != "generate_reply"' in speech_handler
    assert "mark_response_playout" in speech_handler

    facility_flow = SPECIALIST_SOURCE.split("async def find_nearby_health_facilities", 1)[1]
    preamble, final_result = facility_flow.split(
        'self.analytics.mark_success("live-care-lookup")', 1
    )
    assert "facility_lookup_preamble" in preamble
    assert "await speech" in preamble
    assert "return json.dumps" in final_result

    human_help_flow = SOURCE.split("async def create_escalation", 1)[1].split(
        "async def lookup_caller_memory", 1
    )[0]
    assert human_help_flow.index("human_help_receipt_message") < human_help_flow.index(
        'self.analytics.mark_success("human-help")'
    )


def test_startup_memory_lookup_and_fallback_are_application_owned():
    assert "recalled = await self.memory.lookup()" in SOURCE
    assert 'await self.memory.publish_status("unavailable")' in SOURCE
    assert "greeting = GREETING if recalled is None else returning_caller_greeting(recalled)" in SOURCE
    assert "await self.session.say(greeting" in SOURCE


def test_memory_tools_never_accept_a_subject_id_argument():
    tree = ast.parse(SOURCE)
    for node in ast.walk(tree):
        if isinstance(node, ast.AsyncFunctionDef) and node.name in {
            "lookup_caller_memory",
            "save_caller_memory",
            "forget_caller_memory",
        }:
            assert "subject_id" not in [argument.arg for argument in node.args.args]


def test_forget_blocks_save_for_the_same_turn_and_greeting_redacts_conditions():
    assert "self._save_blocked_for_turn = True" in SOURCE
    assert '"reason": "Forget has priority on this turn."' in SOURCE
    assert "self._greeting_in_progress = True" in SOURCE
    safe_lookup_branch = SOURCE.split("if not self._greeting_in_progress:", 1)[0]
    assert 'result["ongoing_conditions"]' not in safe_lookup_branch


def test_consent_response_turn_cannot_restage_a_denied_profile_update():
    assert "consent_turn_consumed = True" in SOURCE
    assert "and not consent_turn_consumed" in SOURCE


def test_facility_payload_is_published_to_ui_but_not_returned_to_the_model():
    assert '"status": payload["status"]' in SPECIALIST_SOURCE
    assert '"instruction": instruction' in SPECIALIST_SOURCE
