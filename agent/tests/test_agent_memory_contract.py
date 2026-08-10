import ast
from pathlib import Path

SOURCE = (Path(__file__).resolve().parents[1] / "src" / "agent.py").read_text(
    encoding="utf-8"
)


def test_agent_registers_three_memory_tools_and_one_live_data_tool():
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
        "find_nearby_health_facilities",
        "forget_caller_memory",
        "lookup_caller_memory",
        "save_caller_memory",
    ]


def test_lookup_is_forced_before_the_first_memory_capable_greeting():
    assert '"function": {"name": "lookup_caller_memory"}' in SOURCE
    assert 'tools=["lookup_caller_memory"]' in SOURCE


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
    assert '"status": payload["status"]' in SOURCE
    assert '"instruction": payload["instruction"]' in SOURCE
