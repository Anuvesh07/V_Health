"""Read-only local Playwright smoke test for the Care Room and Day 5 cards."""

from __future__ import annotations

import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".qa" / "mongo-webapp"
BASE_URL = os.environ.get("QA_BASE_URL", "http://127.0.0.1:3010")
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


def run() -> dict[str, object]:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    report: dict[str, object] = {"console_errors": [], "page_errors": [], "viewports": {}}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=str(CHROME),
        )
        for name, viewport in {
            "desktop": {"width": 1440, "height": 900},
            "mobile": {"width": 375, "height": 812},
        }.items():
            context = browser.new_context(viewport=viewport, reduced_motion="reduce")
            page = context.new_page()
            page.on(
                "console",
                lambda message, label=name: (
                    report["console_errors"].append(f"{label}: {message.text}")
                    if message.type == "error"
                    else None
                ),
            )
            page.on(
                "pageerror",
                lambda error, label=name: report["page_errors"].append(
                    f"{label}: {error}"
                ),
            )

            response = page.goto(BASE_URL, wait_until="networkidle")
            heading = page.get_by_role("heading", level=1).inner_text()
            start_visible = page.get_by_role(
                "button", name="Start Conversation"
            ).is_visible()
            composer_visible = page.get_by_role(
                "textbox", name="Ask About Your Health"
            ).is_visible()

            page.goto(f"{BASE_URL}/design-guide", wait_until="networkidle")
            day5_visible = page.get_by_role(
                "heading", name="Live Facility Tool"
            ).is_visible()
            success_visible = page.get_by_text(
                "Chinmaya Mission Hospital", exact=True
            ).is_visible()
            failure_visible = page.get_by_text(
                "Live Listings Unavailable", exact=True
            ).is_visible()
            timestamp_visible = page.get_by_text(
                "Listing record last edited", exact=False
            ).first.is_visible()
            no_overflow = page.evaluate(
                "document.documentElement.scrollWidth <= document.documentElement.clientWidth"
            )
            page.get_by_role("heading", name="Live Facility Tool").scroll_into_view_if_needed()
            page.screenshot(path=str(OUTPUT / f"{name}.png"), full_page=False)

            report["viewports"][name] = {
                "status": response.status if response else None,
                "heading": heading,
                "start_visible": start_visible,
                "composer_visible": composer_visible,
                "day5_visible": day5_visible,
                "success_visible": success_visible,
                "failure_visible": failure_visible,
                "timestamp_visible": timestamp_visible,
                "no_horizontal_overflow": no_overflow,
            }
            context.close()
        browser.close()

    assert not report["console_errors"], report["console_errors"]
    assert not report["page_errors"], report["page_errors"]
    for result in report["viewports"].values():
        assert result["status"] == 200
        assert all(
            result[key]
            for key in (
                "start_visible",
                "composer_visible",
                "day5_visible",
                "success_visible",
                "failure_visible",
                "timestamp_visible",
                "no_horizontal_overflow",
            )
        )
    (OUTPUT / "report.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    return report


if __name__ == "__main__":
    print(json.dumps(run(), indent=2))
