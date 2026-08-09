"""Two-call provider QA for Day 4 consent-first caller memory.

Run ``enroll``, restart the Python worker completely, then run ``return``.
Additional cases exercise denial, device isolation, and deletion.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import time
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".qa" / "day4-memory"
STATE_PATH = Path(os.environ.get("QA_MEMORY_STATE", OUTPUT / "browser-state.json"))
BASE_URL = os.environ.get("QA_BASE_URL", "http://127.0.0.1:3000")
CALLER_NAME = os.environ.get("QA_MEMORY_NAME", "Asha")
CALLER_LANGUAGE = os.environ.get("QA_MEMORY_LANGUAGE", "english").casefold()
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def status(page: Page, label: str, timeout: int = 45_000) -> None:
    page.locator("header").get_by_text(label, exact=True).first.wait_for(
        state="visible", timeout=timeout
    )


def start(page: Page) -> None:
    page.goto(BASE_URL, wait_until="networkidle")
    page.get_by_role("button", name="Start Conversation").click()
    page.get_by_text("Live", exact=True).wait_for(state="visible", timeout=30_000)


def send(page: Page, text: str) -> None:
    page.locator("#message").fill(text)
    page.get_by_role("button", name="Send message").click()


def transcript(page: Page) -> list[str]:
    return [value.strip() for value in page.locator("aside article").all_inner_texts()]


def wait_for_assistant_text(page: Page, value: str, timeout: float = 45) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if any(value.casefold() in item.casefold() for item in transcript(page)):
            return
        page.wait_for_timeout(250)
    raise AssertionError(f"Assistant transcript did not contain {value!r}")


def run_case(case: str) -> dict[str, object]:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if case in {"return", "forget"} and not STATE_PATH.exists():
        raise FileNotFoundError("Run the enroll phase first so browser cookie state exists.")

    storage_state = str(STATE_PATH) if case in {"return", "forget"} else None
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=str(CHROME),
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
        )
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            permissions=["microphone"],
            storage_state=storage_state,
        )
        page = context.new_page()
        start(page)

        if case == "enroll":
            status(page, "New Caller")
            if CALLER_LANGUAGE == "hindi":
                send(
                    page,
                    f"मेरा नाम {CALLER_NAME} है। मुझे हिंदी पसंद है, मैं adult हूँ, और पिछला "
                    "care level self-care था। अगली बार के लिए इसे याद रखो।",
                )
            else:
                send(
                    page,
                    f"My name is {CALLER_NAME}. I prefer English, I am an adult, and my last "
                    "care level was self-care. Please remember these details for next time.",
                )
            status(page, "Waiting For Permission")
            send(page, "Yes, I consent. Please remember that.")
            status(page, "Remembered")
            context.storage_state(path=str(STATE_PATH))
        elif case == "return":
            status(page, "Welcome Back")
            wait_for_assistant_text(page, CALLER_NAME)
            if CALLER_LANGUAGE == "hindi":
                assert any(
                    any("\u0900" <= character <= "\u097f" for character in item)
                    for item in transcript(page)
                    if item.startswith("V")
                ), "Hindi returning greeting did not contain Devanagari"
        elif case == "denial":
            status(page, "New Caller")
            send(
                page,
                "My name is Nisha and I prefer Hindi. Please remember this for next time.",
            )
            status(page, "Waiting For Permission")
            send(page, "नहीं, इसे याद मत रखो।")
            status(page, "New Caller")
        elif case == "other-browser":
            status(page, "New Caller")
        elif case == "forget":
            status(page, "Welcome Back")
            page.get_by_role("button", name=re.compile("Forget What V Remembers")).click()
            dialog = page.get_by_role("dialog", name="Forget What V Remembers?")
            dialog.get_by_role("button", name="Forget Memory").click()
            status(page, "Forgotten")
            page.get_by_role("button", name="End conversation").click()
            page.get_by_role("dialog", name="End This Conversation?").get_by_role(
                "button", name="End Conversation"
            ).click()
            page.get_by_role("button", name="Start Again").click()
            status(page, "New Caller")

        page.screenshot(path=str(OUTPUT / f"{case}.png"), full_page=False)
        result = {
            "case": case,
            "transcript": transcript(page),
            "cookie_state": STATE_PATH.exists(),
            "language": CALLER_LANGUAGE,
        }
        (OUTPUT / f"{case}.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        context.close()
        browser.close()
        return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "phase", choices=["enroll", "return", "denial", "other-browser", "forget"]
    )
    arguments = parser.parse_args()
    print(json.dumps(run_case(arguments.phase), ensure_ascii=False, indent=2))
