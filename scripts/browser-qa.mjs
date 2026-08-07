import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:3000";
const outputDir = path.resolve(".qa");
await mkdir(outputDir, { recursive: true });

const launchArgs = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
if (process.env.QA_AUDIO_FILE) launchArgs.push(`--use-file-for-fake-audio-capture=${path.resolve(process.env.QA_AUDIO_FILE)}`);

const browser = await chromium.launch({
  headless: true,
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  args: launchArgs,
});

const report = { consoleErrors: [], pageErrors: [], checks: {}, accessibility: {} };

async function inspect(viewport, name) {
  const context = await browser.newContext({ viewport, reducedMotion: "no-preference", permissions: ["microphone"] });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") report.consoleErrors.push(`${name}: ${message.text()}`);
  });
  page.on("pageerror", (error) => report.pageErrors.push(`${name}: ${error.message}`));

  const response = await page.goto(baseUrl, { waitUntil: "networkidle" });
  report.checks[`${name}:status`] = response?.status();
  report.checks[`${name}:horizontalOverflow`] = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  report.checks[`${name}:mainHeading`] = await page.getByRole("heading", { level: 1 }).innerText();
  report.checks[`${name}:microphoneButton`] = await page.getByRole("button", { name: "Start talking" }).isVisible();
  await page.screenshot({ path: path.join(outputDir, `${name}-initial.png`), fullPage: true });

  const axe = await new AxeBuilder({ page }).analyze();
  report.accessibility[name] = axe.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.flatMap((node) => node.target),
  }));

  if (name === "desktop") {
    const connectionPanel = page.getByRole("button", { name: /Voice Connection/ });
    report.checks["desktop:compactConnectionStatus"] = await connectionPanel.isVisible();
    report.checks["desktop:offlineBeforeConnect"] = await page.getByText("Offline", { exact: true }).isVisible();
    report.checks["desktop:pipelineCollapsedByDefault"] = await connectionPanel.getAttribute("aria-expanded") === "false";
    await connectionPanel.click();

    for (const label of ["Microphone", "Speech to text", "AI request", "Murf TTS", "Audio playback"]) {
      report.checks[`desktop:pipeline:${label}`] = await page.getByText(label, { exact: true }).isVisible();
    }

    const responsePromise = page.waitForResponse((response) => response.url().endsWith("/api/connection-details"));
    await page.getByRole("button", { name: "Start talking" }).click();
    const connectionResponse = await responsePromise;
    report.checks["desktop:connectionStatus"] = connectionResponse.status();
    if (connectionResponse.status() !== 200) {
      const alert = page.getByRole("alert").filter({ hasText: "LiveKit is not configured" });
      await alert.waitFor();
      report.checks["desktop:configurationErrorVisible"] = true;
    } else {
      if (!process.env.QA_AUDIO_FILE) throw new Error("QA_AUDIO_FILE is required to validate configured speech-to-text.");
      await page.getByText("Live", { exact: true }).waitFor({ timeout: 15_000 });
      const liveConnectionPanel = page.getByRole("button", { name: /Voice Connection/ });
      if (await liveConnectionPanel.getAttribute("aria-expanded") === "false") {
        await liveConnectionPanel.click();
      }
      await page.getByText(/Permission granted|Capturing audio/).waitFor({ timeout: 15_000 });
      const userMessages = page.locator("aside article").filter({ has: page.getByText("You", { exact: true }) });
      await userMessages.first().waitFor({ timeout: 30_000 });
      const assistantMessages = page.locator("aside article").filter({ has: page.getByText("V", { exact: true }) });
      await assistantMessages.first().waitFor({ timeout: 30_000 });
      const assistantCountBeforeTurn = await assistantMessages.count();
      await page.locator("#message").fill("Reply with one short friendly greeting.");
      const thinkingStarted = page.getByText("Generating response", { exact: true }).waitFor({ timeout: 15_000 });
      const ttsStarted = page.getByText(/Murf Falcon 2 generating speech — Anisha/).waitFor({ timeout: 30_000 });
      const playbackStarted = page.getByText("Playing assistant voice", { exact: true }).waitFor({ timeout: 30_000 });
      await page.getByRole("button", { name: "Send message" }).click();
      await thinkingStarted;
      await assistantMessages.nth(assistantCountBeforeTurn).waitFor({ timeout: 30_000 });
      await ttsStarted;
      await playbackStarted;
      report.checks["desktop:liveMicrophone"] = true;
      report.checks["desktop:liveSttTranscript"] = true;
      report.checks["desktop:liveAiResponse"] = true;
      report.checks["desktop:liveMurfAudio"] = true;
      report.checks["desktop:livePlayback"] = true;
    }
    await page.screenshot({ path: path.join(outputDir, "desktop-after-connect.png"), fullPage: true });

    await page.getByRole("button", { name: "Use light theme" }).click();
    report.checks["desktop:lightTheme"] = await page.locator("html").evaluate((element) => !element.classList.contains("dark"));
    await page.keyboard.press("t");
    report.checks["desktop:textShortcut"] = await page.locator("#message").evaluate((element) => element === document.activeElement);
  }

  await context.close();
}

try {
  await inspect({ width: 1440, height: 900 }, "desktop");
  await inspect({ width: 768, height: 1024 }, "tablet");
  await inspect({ width: 375, height: 812 }, "mobile");
} finally {
  await browser.close();
}

await writeFile(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
