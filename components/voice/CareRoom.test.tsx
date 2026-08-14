// @vitest-environment jsdom

import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CareRoom } from "@/components/voice/CareRoom";
import type { PipelineStage, VoiceSession } from "@/types/conversation";

vi.mock("framer-motion", () => {
  const motionElement = (tag: keyof React.JSX.IntrinsicElements) => React.forwardRef<HTMLElement, Record<string, unknown>>(
    ({ initial: _initial, animate: _animate, exit: _exit, ...props }, ref) => React.createElement(tag, { ...props, ref }),
  );
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    motion: { div: motionElement("div"), p: motionElement("p"), section: motionElement("section") },
    useReducedMotion: () => false,
  };
});

vi.mock("@/components/voice/AppHeader", () => ({
  AppHeader: ({ memory, onForgetMemory, forgetTriggerRef }: {
    memory: VoiceSession["memory"];
    onForgetMemory: () => void;
    forgetTriggerRef: React.Ref<HTMLButtonElement>;
  }) => React.createElement(
    "header",
    null,
    "V",
    memory.canForget
      ? React.createElement("button", { ref: forgetTriggerRef, onClick: onForgetMemory }, "Welcome Back. Forget What V Remembers")
      : null,
  ),
}));
vi.mock("@/components/voice/VitalHalo", () => ({
  VitalHalo: ({ state }: { state: string }) => {
    const labels: Record<string, string> = {
      idle: "Ready To Talk",
      connecting: "Connecting To Your Agent…",
      listening: "Listening To You",
      thinking: "Thinking Carefully",
      speaking: "V Is Speaking",
      reconnecting: "Reconnecting",
      ended: "Conversation Ended",
      error: "Needs Attention",
    };
    return React.createElement("div", { role: "status" }, labels[state]);
  },
}));
vi.mock("@/components/voice/ConversationRail", () => ({ ConversationRail: ({ session }: { session: VoiceSession }) => React.createElement("aside", null, `Transcript: ${session.messages.length}`) }));
vi.mock("@/components/voice/PipelineDebugPanel", () => ({ PipelineDebugPanel: () => React.createElement("div", null, "Voice Connection") }));

const stages: PipelineStage[] = ["microphone", "stt", "ai", "tts", "playback"];

function makeSession(overrides: Partial<VoiceSession> = {}): VoiceSession {
  return {
    state: "idle",
    messages: [],
    guidance: null,
    isMuted: false,
    isMicrophoneMuted: false,
    isConnected: false,
    error: null,
    interimTranscript: "",
    memory: { status: "inactive", canForget: false },
    activeAgent: "main",
    diagnostics: Object.fromEntries(stages.map((stage) => [stage, { status: "idle", detail: stage, updatedAt: 1 }])) as VoiceSession["diagnostics"],
    start: vi.fn(async () => undefined),
    toggleMicrophone: vi.fn(async () => undefined),
    toggleMute: vi.fn(),
    sendText: vi.fn(async () => true),
    end: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    forgetMemory: vi.fn(async () => true),
    ...overrides,
  };
}

describe("CareRoom states", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
  });

  it("shows one clear Ready action", () => {
    const session = makeSession();
    render(React.createElement(CareRoom, { session }));
    fireEvent.click(screen.getByRole("button", { name: "Start Conversation" }));
    expect(session.start).toHaveBeenCalledOnce();
  });

  it("disables duplicate actions while connecting", () => {
    render(React.createElement(CareRoom, { session: makeSession({ state: "connecting" }) }));
    expect(screen.getByRole("button", { name: "Connecting…" })).toBeDisabled();
  });

  it("keeps the completed transcript visible in the Ended state", () => {
    const session = makeSession({
      state: "ended",
      messages: [{ id: "one", role: "assistant", text: "Take care", createdAt: 1 }],
    });
    render(React.createElement(CareRoom, { session }));
    expect(screen.getByText("Transcript: 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start Again" })).toBeVisible();
  });

  it("keeps a clearly labelled microphone mute control while V is speaking", () => {
    render(React.createElement(CareRoom, { session: makeSession({ state: "speaking", isConnected: true }) }));
    expect(screen.getByText("V Is Speaking")).toBeVisible();
    expect(screen.getByRole("button", { name: "Mute microphone" })).toBeVisible();
  });

  it("shows that V cannot hear the presenter while the microphone is muted", () => {
    const toggleMicrophone = vi.fn(async () => undefined);
    render(React.createElement(CareRoom, { session: makeSession({
      state: "listening",
      isConnected: true,
      isMicrophoneMuted: true,
      toggleMicrophone,
    }) }));

    expect(screen.getByText("Microphone muted. V cannot hear your demo narration.")).toBeVisible();
    expect(screen.getByText("Mic Off — V Cannot Hear You")).toBeVisible();
    const button = screen.getByRole("button", { name: "Unmute microphone" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button);
    expect(toggleMicrophone).toHaveBeenCalledOnce();
  });

  it.each([
    ["listening", "Listening To You", "Speak naturally, in your own words."],
    ["thinking", "Thinking Carefully", "V is checking what you shared for a safe next step."],
    ["reconnecting", "Reconnecting", "Your conversation is safe while V reconnects…"],
  ] as const)("announces the %s state with recovery guidance", (state, label, guidance) => {
    render(React.createElement(CareRoom, { session: makeSession({ state, isConnected: true }) }));
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText(guidance)).toHaveAttribute("aria-live", "polite");
  });

  it("shows the specialist role and confirms conversation continuity", () => {
    render(React.createElement(CareRoom, {
      session: makeSession({ activeAgent: "clinic-specialist", state: "listening", isConnected: true }),
    }));

    expect(screen.getByRole("status", { name: "Clinic & appointment specialist" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Let’s plan your next care visit." })).toBeInTheDocument();
    expect(screen.getByText("Your request and recent conversation came with you.")).toBeInTheDocument();
  });

  it("closes the end dialog with Escape and restores focus", async () => {
    render(React.createElement(CareRoom, { session: makeSession({ state: "listening", isConnected: true }) }));
    const trigger = screen.getByRole("button", { name: "End conversation" });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "End This Conversation?" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep Talking" })).toHaveFocus());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("shows actionable microphone recovery copy", () => {
    const retry = vi.fn(async () => undefined);
    render(React.createElement(CareRoom, { session: makeSession({
      state: "error",
      retry,
      error: {
        category: "permission-denied",
        title: "Microphone Access Is Blocked",
        message: "Allow access in this site’s controls.",
        retryable: true,
      },
    }) }));
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not offer Retry for a non-retryable message error", () => {
    render(React.createElement(CareRoom, { session: makeSession({
      state: "error",
      error: {
        category: "message",
        title: "Message Not Sent",
        message: "Check your connection before sending again.",
        retryable: false,
      },
    }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Message Not Sent");
    expect(screen.queryByRole("button", { name: "Try Again" })).not.toBeInTheDocument();
  });

  it("confirms Forget, restores focus on Escape, and sends an explicit request", async () => {
    const forgetMemory = vi.fn(async () => true);
    render(React.createElement(CareRoom, { session: makeSession({
      state: "listening",
      isConnected: true,
      memory: { status: "recognized", canForget: true },
      forgetMemory,
    }) }));
    const trigger = screen.getByRole("button", { name: /Forget What V Remembers/ });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Forget What V Remembers?" })).toHaveTextContent(
      "This deletes your saved name and care preferences. It does not end this conversation.",
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep Memory" })).toHaveFocus());
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Forget Memory" }));
    await waitFor(() => expect(forgetMemory).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog", { name: "Forget What V Remembers?" })).not.toBeInTheDocument();
  });

  it("keeps the Forget dialog open with actionable copy when sending fails", async () => {
    render(React.createElement(CareRoom, { session: makeSession({
      state: "listening",
      isConnected: true,
      memory: { status: "saved", canForget: true },
      forgetMemory: vi.fn(async () => false),
    }) }));
    fireEvent.click(screen.getByRole("button", { name: /Forget What V Remembers/ }));
    fireEvent.click(screen.getByRole("button", { name: "Forget Memory" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your connection and try again");
  });

  it("keeps deletion pending until the agent confirms it", async () => {
    let confirmDeletion: (value: boolean) => void = () => undefined;
    const forgetMemory = vi.fn(() => new Promise<boolean>((resolve) => {
      confirmDeletion = resolve;
    }));
    render(React.createElement(CareRoom, { session: makeSession({
      state: "listening",
      isConnected: true,
      memory: { status: "recognized", canForget: true },
      forgetMemory,
    }) }));
    fireEvent.click(screen.getByRole("button", { name: /Forget What V Remembers/ }));
    fireEvent.click(screen.getByRole("button", { name: "Forget Memory" }));
    expect(screen.getByRole("button", { name: "Forgetting…" })).toBeDisabled();
    confirmDeletion(true);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
