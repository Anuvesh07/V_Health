// @vitest-environment jsdom

import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationRail } from "@/components/voice/ConversationRail";
import type { PipelineStage, VoiceSession } from "@/types/conversation";

const scrollMocks = vi.hoisted(() => ({
  followLatest: vi.fn(),
  jumpToLatest: vi.fn(),
}));

vi.mock("@/hooks/useTranscriptScroll", () => ({
  useTranscriptScroll: () => ({
    viewportRef: { current: null },
    pinned: true,
    onScroll: vi.fn(),
    onUserScrollIntent: vi.fn(),
    followLatest: scrollMocks.followLatest,
    jumpToLatest: scrollMocks.jumpToLatest,
  }),
}));

vi.mock("framer-motion", () => {
  const article = React.forwardRef<HTMLElement, Record<string, unknown>>(
    ({ initial: _initial, animate: _animate, exit: _exit, ...props }, ref) => React.createElement("article", { ...props, ref }),
  );
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    motion: { article },
  };
});

const stages: PipelineStage[] = ["microphone", "stt", "ai", "tts", "playback"];

function makeSession(overrides: Partial<VoiceSession> = {}): VoiceSession {
  return {
    state: "listening",
    messages: [],
    guidance: null,
    isMuted: false,
    isMicrophoneMuted: false,
    isConnected: true,
    error: null,
    interimTranscript: "",
    memory: { status: "inactive", canForget: false },
    activeAgent: "main",
    diagnostics: Object.fromEntries(stages.map((stage) => [stage, { status: "ready", detail: stage, updatedAt: 1 }])) as VoiceSession["diagnostics"],
    start: vi.fn(async () => undefined),
    toggleMicrophone: vi.fn(async () => undefined),
    toggleMute: vi.fn(),
    sendText: vi.fn(async () => true),
    end: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    forgetMemory: vi.fn(async () => false),
    ...overrides,
  };
}

describe("ConversationRail", () => {
  afterEach(() => cleanup());

  it("disables the composer after a conversation ends", () => {
    render(React.createElement(ConversationRail, { session: makeSession({ state: "ended", isConnected: false }) }));
    expect(screen.getByRole("textbox", { name: "Ask About Your Health" })).toBeDisabled();
    expect(screen.getByPlaceholderText("Start again to send a message…")).toBeVisible();
  });

  it("pins to latest only after a typed message is accepted", async () => {
    const sendText = vi.fn(async () => true);
    render(React.createElement(ConversationRail, { session: makeSession({ sendText }) }));
    fireEvent.change(screen.getByRole("textbox", { name: "Ask About Your Health" }), { target: { value: "I have a headache" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendText).toHaveBeenCalledWith("I have a headache"));
    expect(scrollMocks.followLatest).toHaveBeenCalledOnce();
  });

  it("does not move the transcript when the composer receives focus", () => {
    scrollMocks.followLatest.mockClear();
    render(React.createElement(ConversationRail, { session: makeSession() }));
    fireEvent.focus(screen.getByRole("textbox", { name: "Ask About Your Health" }));
    expect(scrollMocks.followLatest).not.toHaveBeenCalled();
  });

  it("does not clear or pin when message delivery fails", async () => {
    scrollMocks.followLatest.mockClear();
    const sendText = vi.fn(async () => false);
    render(React.createElement(ConversationRail, { session: makeSession({ sendText }) }));
    const input = screen.getByRole("textbox", { name: "Ask About Your Health" });
    fireEvent.change(input, { target: { value: "Please retry" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendText).toHaveBeenCalled());
    expect(input).toHaveValue("Please retry");
    expect(scrollMocks.followLatest).not.toHaveBeenCalled();
  });
});
