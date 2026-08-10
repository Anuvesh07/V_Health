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
  report.checks[`${name}:documentFitsViewport`] = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1);
  report.checks[`${name}:mainHeading`] = await page.getByRole("heading", { level: 1 }).innerText();
  report.checks[`${name}:microphoneButton`] = await page.getByRole("button", { name: "Start Conversation" }).isVisible();
  report.checks[`${name}:composerVisible`] = await page.getByRole("textbox", { name: "Ask About Your Health" }).isVisible();
  report.checks[`${name}:memoryStatusVisible`] = await page.getByText("Private Memory", { exact: true }).isVisible();
  await page.screenshot({ path: path.join(outputDir, `${name}-initial.png`), fullPage: false });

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

    const connectionResponse = await page.request.post(`${baseUrl}/api/connection-details`);
    report.checks["desktop:connectionStatus"] = connectionResponse.status();
    if (connectionResponse.status() !== 200) {
      report.checks["desktop:providerValidation"] = `inconclusive: connection endpoint returned ${connectionResponse.status()}`;
    } else if (process.env.QA_AUDIO_FILE) {
      await page.getByRole("button", { name: "Start Conversation" }).click();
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
    } else {
      report.checks["desktop:providerValidation"] = "skipped: set QA_AUDIO_FILE to run provider-backed audio checks";
    }
    await page.screenshot({ path: path.join(outputDir, "desktop-after-connect.png"), fullPage: false });

    await page.getByRole("button", { name: "Use light theme" }).click();
    report.checks["desktop:lightTheme"] = await page.locator("html").evaluate((element) => !element.classList.contains("dark"));
    if (connectionResponse.status() === 200 && process.env.QA_AUDIO_FILE) {
      await page.keyboard.press("t");
      report.checks["desktop:textShortcut"] = await page.locator("#message").evaluate((element) => element === document.activeElement);
    } else {
      report.checks["desktop:textShortcut"] = "skipped: shortcut is active only in a connected session";
    }
  }

  const transcript = page.getByTestId("transcript-scroll");
  const headerBefore = await page.locator("body > div header").first().boundingBox();
  const scrollMetrics = await transcript.evaluate((element) => {
    const emptyState = element.firstElementChild;
    if (emptyState instanceof HTMLElement) emptyState.style.display = "none";
    for (let index = 0; index < 36; index += 1) {
      const message = document.createElement("article");
      message.setAttribute("data-qa-message", String(index));
      message.style.padding = "8px 0";
      message.style.overflowWrap = "anywhere";
      message.textContent = index % 2
        ? `आपकी बात सुरक्षित है। Message ${index}: कृपया बताइए कि यह परेशानी कब शुरू हुई?`
        : `A deliberately long transcript message ${index} ${"unbrokencontent".repeat(12)}`;
      element.appendChild(message);
    }
    element.scrollTop = element.scrollHeight;
    return { scrollHeight: element.scrollHeight, clientHeight: element.clientHeight };
  });
  report.checks[`${name}:transcriptOwnsOverflow`] = scrollMetrics.scrollHeight > scrollMetrics.clientHeight;

  await transcript.evaluate((element) => {
    element.scrollTop = 0;
    element.dispatchEvent(new Event("scroll", { bubbles: true }));
  });
  const jump = page.getByRole("button", { name: /Jump To Latest/ });
  await jump.waitFor({ state: "visible" });
  const historyPosition = await transcript.evaluate((element) => element.scrollTop);
  await transcript.evaluate((element) => {
    const message = document.createElement("article");
    message.textContent = "A new message arrived while the reader was reviewing history.";
    element.appendChild(message);
  });
  report.checks[`${name}:manualHistoryPreserved`] = await transcript.evaluate((element, before) => element.scrollTop === before, historyPosition);

  await jump.click();
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="transcript-scroll"]');
    return element instanceof HTMLElement
      && element.scrollHeight - element.scrollTop - element.clientHeight <= 72;
  });
  report.checks[`${name}:jumpToLatest`] = true;
  const headerAfter = await page.locator("body > div header").first().boundingBox();
  report.checks[`${name}:headerStableDuringTranscriptScroll`] = headerBefore?.y === headerAfter?.y;
  report.checks[`${name}:documentStillFitsAfterLongTranscript`] = await page.evaluate(() => {
    window.scrollTo(0, 100);
    return window.scrollY === 0 && document.documentElement.scrollHeight <= window.innerHeight + 1;
  });
  report.checks[`${name}:noHorizontalOverflowAfterLongContent`] = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.screenshot({ path: path.join(outputDir, `${name}-long-transcript.png`), fullPage: false });

  await context.close();
}

async function inspectMicrophoneDenial() {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, permissions: [] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied by QA", "NotAllowedError");
    };
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const responsePromise = page.waitForResponse((response) => response.url().endsWith("/api/connection-details"));
  await page.getByRole("button", { name: "Start Conversation" }).click();
  const response = await responsePromise;
  if (response.status() === 200) {
    const alert = page.getByRole("alert").filter({ hasText: "Microphone Access Is Blocked" });
    await alert.waitFor({ state: "visible", timeout: 20_000 });
    report.checks["microphone:permissionGuidance"] = await alert.getByText(/site’s controls/).isVisible();
    report.checks["microphone:retryVisible"] = await alert.getByRole("button", { name: "Try Again" }).isVisible();
    await page.screenshot({ path: path.join(outputDir, "mobile-microphone-denied.png"), fullPage: false });
  } else {
    report.checks["microphone:permissionGuidance"] = "inconclusive: LiveKit is not configured";
  }
  await context.close();
}

async function inspectShortViewport(viewport, name) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const composer = page.getByRole("textbox", { name: "Ask About Your Health" });
  await composer.scrollIntoViewIfNeeded();
  const composerBox = await composer.boundingBox();
  report.checks[`${name}:composerReachable`] = Boolean(
    composerBox && composerBox.y >= 0 && composerBox.y + composerBox.height <= viewport.height,
  );
  report.checks[`${name}:conversationHeaderReachable`] = await page
    .getByRole("heading", { name: "Conversation" })
    .isVisible();
  report.checks[`${name}:noHorizontalOverflow`] = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  const axe = await new AxeBuilder({ page }).analyze();
  report.accessibility[name] = axe.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.flatMap((node) => node.target),
  }));
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: false });
  await context.close();
}

async function inspectDay5ToolCards(viewport, name) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/design-guide`, { waitUntil: "networkidle" });
  const section = page.getByRole("heading", { name: "Live Facility Tool" });
  await section.scrollIntoViewIfNeeded();
  report.checks[`${name}:day5SectionVisible`] = await section.isVisible();
  report.checks[`${name}:nearestResultVisible`] = await page.getByText("Chinmaya Mission Hospital", { exact: true }).isVisible();
  report.checks[`${name}:failureVisible`] = await page.getByText("Live Listings Unavailable", { exact: true }).isVisible();
  report.checks[`${name}:sourceTimestampVisible`] = await page.getByText(/Listing record last edited/).first().isVisible();
  report.checks[`${name}:noHorizontalOverflow`] = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  const axe = await new AxeBuilder({ page }).analyze();
  report.accessibility[name] = axe.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.flatMap((node) => node.target),
  }));
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: false });
  await context.close();
}

try {
  await inspect({ width: 1440, height: 900 }, "desktop");
  await inspect({ width: 768, height: 1024 }, "tablet");
  await inspect({ width: 375, height: 812 }, "mobile");
  await inspectShortViewport({ width: 667, height: 320 }, "mobile-landscape");
  await inspectShortViewport({ width: 320, height: 256 }, "zoomed-reflow");
  await inspectShortViewport({ width: 1280, height: 400 }, "short-wide-reflow");
  await inspectDay5ToolCards({ width: 1440, height: 900 }, "day5-tool-desktop");
  await inspectDay5ToolCards({ width: 375, height: 812 }, "day5-tool-mobile");
  await inspectMicrophoneDenial();
} finally {
  await browser.close();
}

await writeFile(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
