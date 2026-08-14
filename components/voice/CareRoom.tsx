"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Keyboard,
  Network,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AppHeader } from "@/components/voice/AppHeader";
import { ConversationRail } from "@/components/voice/ConversationRail";
import { PipelineDebugPanel } from "@/components/voice/PipelineDebugPanel";
import { VitalHalo } from "@/components/voice/VitalHalo";
import type { VoiceSession, VoiceState } from "@/types/conversation";
import { activeAgentCopy } from "@/lib/agent-presence";

const instructions: Record<VoiceState, string> = {
  idle: "Tell V what you’re feeling when you’re ready.",
  connecting: "Opening a private voice room for you…",
  listening: "Speak naturally, in your own words.",
  thinking: "V is checking what you shared for a safe next step.",
  speaking: "You can speak to interrupt at any time.",
  reconnecting: "Your conversation is safe while V reconnects…",
  ended: "Your transcript stays here until you start again.",
  error: "Use the recovery step below to continue.",
};

type CareRoomProps = {
  session: VoiceSession;
};

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof HTMLElement
    && Boolean(target.closest("button, a, input, textarea, select, [contenteditable='true']"));
}

export function CareRoom({ session }: CareRoomProps) {
  const reduceMotion = useReducedMotion();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetPending, setForgetPending] = useState(false);
  const [forgetError, setForgetError] = useState("");
  const endTriggerRef = useRef<HTMLButtonElement>(null);
  const keepTalkingRef = useRef<HTMLButtonElement>(null);
  const confirmEndRef = useRef<HTMLButtonElement>(null);
  const forgetTriggerRef = useRef<HTMLButtonElement>(null);
  const keepMemoryRef = useRef<HTMLButtonElement>(null);
  const confirmForgetRef = useRef<HTMLButtonElement>(null);
  const isReady = session.state === "idle" && !session.isConnected;
  const isEnded = session.state === "ended";
  const isConnecting = session.state === "connecting" || session.state === "reconnecting";
  const agentCopy = activeAgentCopy(session.activeAgent);

  const closeEndDialog = useCallback(() => {
    setConfirmEnd(false);
    window.requestAnimationFrame(() => endTriggerRef.current?.focus());
  }, []);

  const closeForgetDialog = useCallback(() => {
    if (forgetPending) return;
    setConfirmForget(false);
    setForgetError("");
    window.requestAnimationFrame(() => forgetTriggerRef.current?.focus());
  }, [forgetPending]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || isInteractiveTarget(event.target)) return;
      if (!session.isConnected || isConnecting || isEnded) return;
      event.preventDefault();
      void session.toggleMicrophone();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isConnecting, isEnded, session]);

  useEffect(() => {
    if (!confirmEnd) return;
    keepTalkingRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeEndDialog();
        return;
      }
      if (event.key !== "Tab") return;
      const first = keepTalkingRef.current;
      const last = confirmEndRef.current;
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeEndDialog, confirmEnd]);

  useEffect(() => {
    if (!confirmForget) return;
    keepMemoryRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !forgetPending) {
        event.preventDefault();
        closeForgetDialog();
        return;
      }
      if (event.key !== "Tab") return;
      const first = keepMemoryRef.current;
      const last = confirmForgetRef.current;
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeForgetDialog, confirmForget, forgetPending]);

  async function endConversation() {
    setConfirmEnd(false);
    await session.end();
  }

  async function forgetMemory() {
    setForgetPending(true);
    setForgetError("");
    const sent = await session.forgetMemory();
    setForgetPending(false);
    if (!sent) {
      setForgetError("V could not confirm deletion. Check your connection and try again.");
      return;
    }
    setConfirmForget(false);
    window.requestAnimationFrame(() => forgetTriggerRef.current?.focus());
  }

  return (
    <div className="care-room-shell grain care-room-bg flex h-dvh max-h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-background text-foreground">
      <a href="#main-content" className="focus-ring fixed left-3 top-3 z-50 -translate-y-24 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform focus-visible:translate-y-0">Skip To Main Content</a>
      <AppHeader
        memory={session.memory}
        onForgetMemory={() => {
          setConfirmEnd(false);
          setConfirmForget(true);
        }}
        forgetPending={forgetPending}
        forgetTriggerRef={forgetTriggerRef}
      />

      {session.error ? (
        <div className="relative z-10 flex shrink-0 items-start justify-center gap-3 border-b border-destructive/25 bg-destructive/10 px-4 py-2.5 text-sm text-destructive" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 max-w-3xl flex-1 sm:flex sm:items-center sm:gap-2">
            <p className="font-semibold">{session.error.title}</p>
            <p className="mt-0.5 text-pretty text-xs leading-relaxed sm:mt-0 sm:text-sm">{session.error.message}</p>
          </div>
          {session.error.retryable ? (
            <button className="focus-ring shrink-0 rounded-sm font-semibold underline underline-offset-2" onClick={() => void session.retry()}>Try Again</button>
          ) : null}
        </div>
      ) : null}

      <main id="main-content" tabIndex={-1} className="care-room-main relative z-10 grid min-h-0 min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden lg:grid-cols-[minmax(0,1fr)_23rem] lg:grid-rows-1">
        <section className="care-room-stage relative flex min-h-0 min-w-0 flex-col items-center overflow-hidden px-4 py-3 sm:px-7 sm:py-5 lg:justify-between lg:px-8 lg:py-8" aria-labelledby="care-room-title">
          <div className="w-full max-w-xl shrink-0 text-center">
            <div className="mb-2 hidden items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary sm:flex lg:mb-3">
              <ShieldCheck className="size-3.5" aria-hidden="true" /> Your Private Care Room
            </div>
            <div
              className="mx-auto mb-3 inline-flex min-h-7 items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary"
              role="status"
              aria-label={agentCopy.label}
              aria-live="polite"
              aria-atomic="true"
            >
              <Network className="size-3.5" aria-hidden="true" />
              {agentCopy.label}
            </div>
            <h1 id="care-room-title" className="font-display text-[clamp(1.65rem,7vw,2.4rem)] font-medium leading-none tracking-[-0.035em] text-balance lg:text-[clamp(2.3rem,4.2vw,4.25rem)]">
              {agentCopy.heading}
            </h1>
            <p className="mx-auto mt-3 hidden max-w-md text-sm leading-relaxed text-pretty text-muted-foreground sm:block">
              {agentCopy.description}
            </p>
          </div>

          <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-1 lg:py-3">
            <VitalHalo state={session.state} />
            <AnimatePresence mode="wait">
              <motion.p
                key={`${session.state}-${session.isMicrophoneMuted ? "muted" : "live"}`}
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="mt-8 max-w-sm text-center text-xs leading-relaxed text-muted-foreground sm:mt-10 sm:text-sm lg:mt-12"
                aria-live="polite"
              >
                {session.isMicrophoneMuted && session.isConnected
                  ? "Microphone muted. V cannot hear your demo narration."
                  : instructions[session.state]}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="flex w-full max-w-md shrink-0 flex-col items-center">
            {isReady ? (
              <Button onClick={() => void session.start()} className="min-w-48">
                <Mic aria-hidden="true" /> Start Conversation
              </Button>
            ) : isEnded ? (
              <Button onClick={() => void session.start()} className="min-w-40">
                <RotateCcw aria-hidden="true" /> Start Again
              </Button>
            ) : session.state === "error" && !session.isConnected ? (
              null
            ) : session.state === "connecting" ? (
              <Button disabled className="min-w-48">Connecting…</Button>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Button variant="secondary" size="icon" onClick={session.toggleMute} aria-label={session.isMuted ? "Turn V’s voice on" : "Mute V’s voice"}>
                    {session.isMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
                  </Button>
                  <Button
                    size="largeIcon"
                    onClick={() => void session.toggleMicrophone()}
                    disabled={isConnecting}
                    aria-label={session.isMicrophoneMuted ? "Unmute microphone" : "Mute microphone"}
                    aria-pressed={session.isMicrophoneMuted}
                    className={session.isMicrophoneMuted ? "bg-warning text-accent-foreground hover:bg-warning/90" : "shadow-sm"}
                  >
                    {session.isMicrophoneMuted ? <MicOff className="size-6" aria-hidden="true" /> : <Mic className="size-6" aria-hidden="true" />}
                  </Button>
                  <Button ref={endTriggerRef} variant="ghost" size="icon" onClick={() => setConfirmEnd(true)} aria-label="End conversation">
                    <PhoneOff aria-hidden="true" />
                  </Button>
                </div>
                <div className="mt-2 flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
                  <Keyboard className="hidden size-3.5 sm:block" aria-hidden="true" />
                  <span>{session.isMicrophoneMuted ? "Mic Off — V Cannot Hear You" : isConnecting ? "Reconnecting…" : "Mic On — Tap To Mute"}</span>
                  <span className="hidden sm:inline">· Space</span>
                </div>
              </>
            )}
          </div>

          <div className="mt-2 flex shrink-0 flex-wrap items-center justify-center gap-x-2 text-[0.66rem] text-muted-foreground sm:mt-3">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Not A Replacement For A Doctor
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Emergency? <span className="font-semibold text-foreground underline decoration-destructive underline-offset-2">Call Local Services</span></span>
          </div>
          {!isEnded && session.state !== "error" ? (
            <div className="hidden w-full justify-center sm:flex"><PipelineDebugPanel session={session} /></div>
          ) : null}
        </section>

        <ConversationRail session={session} />
      </main>

      <AnimatePresence>
        {confirmEnd ? (
          <motion.div className="fixed inset-0 z-50 grid place-items-center overscroll-contain bg-background/75 p-4 backdrop-blur-sm" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.currentTarget === event.target && closeEndDialog()}>
            <motion.section role="dialog" aria-modal="true" aria-labelledby="end-title" aria-describedby="end-description" initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-sm">
              <h2 id="end-title" className="text-lg font-semibold">End This Conversation?</h2>
              <p id="end-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">You can review this transcript until you start another conversation.</p>
              <div className="mt-5 flex justify-end gap-2">
                <Button ref={keepTalkingRef} variant="secondary" onClick={closeEndDialog}>Keep Talking</Button>
                <Button ref={confirmEndRef} variant="destructive" onClick={() => void endConversation()}>End Conversation</Button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {confirmForget ? (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center overscroll-contain bg-background/75 p-4 backdrop-blur-sm"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => event.currentTarget === event.target && closeForgetDialog()}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-labelledby="forget-title"
              aria-describedby="forget-description"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-sm"
            >
              <h2 id="forget-title" className="text-lg font-semibold text-balance">Forget What V Remembers?</h2>
              <p id="forget-description" className="mt-2 break-words text-sm leading-relaxed text-muted-foreground">
                This deletes your saved name and care preferences. It does not end this conversation.
              </p>
              {forgetError ? <p className="mt-3 text-sm text-destructive" role="alert">{forgetError}</p> : null}
              <div className="mt-5 flex justify-end gap-2">
                <Button ref={keepMemoryRef} variant="secondary" onClick={closeForgetDialog} disabled={forgetPending}>Keep Memory</Button>
                <Button ref={confirmForgetRef} variant="destructive" onClick={() => void forgetMemory()} disabled={forgetPending}>
                  {forgetPending ? "Forgetting…" : "Forget Memory"}
                </Button>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
