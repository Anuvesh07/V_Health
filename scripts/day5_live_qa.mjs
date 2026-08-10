import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:3000";
const question = process.env.QA_DAY5_QUESTION || "Find a nearby hospital in Indiranagar, Bengaluru.";
const outputDir = path.resolve(".qa", "day5");
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});

const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  permissions: ["microphone"],
});
const page = await context.newPage();
const report = { question, connected: false, toolCard: false, sourceVisible: false, failure: null };

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Start Conversation" }).click();
  await page.getByText("Live", { exact: true }).waitFor({ timeout: 30_000 });
  report.connected = true;

  const composer = page.getByRole("textbox", { name: "Ask About Your Health" });
  await composer.fill(question);
  await page.getByRole("button", { name: "Send message" }).click();

  const toolCard = page.getByRole("heading", { name: "Nearby Care" });
  await toolCard.waitFor({ timeout: 60_000 });
  report.toolCard = true;
  report.sourceVisible = await page.getByRole("link", { name: /OpenStreetMap data attribution/ }).isVisible();
  report.failure = await page.getByText("Live Listings Unavailable", { exact: true }).isVisible()
    ? "live source returned the graceful fallback"
    : null;
  await page.screenshot({ path: path.join(outputDir, "day5-live-tool.png"), fullPage: false });
  console.log(JSON.stringify(report, null, 2));
  if (report.failure) process.exitCode = 2;
} finally {
  await context.close();
  await browser.close();
}
