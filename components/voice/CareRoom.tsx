"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Keyboard, Mic, MicOff, PhoneOff, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AppHeader } from "@/components/voice/AppHeader";
import { ConversationRail } from "@/components/voice/ConversationRail";
import { PipelineDebugPanel } from "@/components/voice/PipelineDebugPanel";
import { VitalHalo } from "@/components/voice/VitalHalo";
import type { VoiceSession, VoiceState } from "@/types/conversation";

const instructions: Record<VoiceState, string> = {
  idle: "Tap the microphone and tell me what you’re feeling.",
  connecting: "Making a private connection…",
  listening: "I’m listening. Speak naturally, in your own words.",
  thinking: "I’m checking what you shared for a safe next step.",
  speaking: "You can interrupt me at any time by tapping the microphone.",
  reconnecting: "Your conversation is safe. Rejoining now…",
  error: "Check the message below to continue.",
};

type CareRoomProps = {
  session: VoiceSession;
};

export function CareRoom({ session }: CareRoomProps) {
  const [confirmEnd, setConfirmEnd] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      event.preventDefault();
      void session.toggleMicrophone();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [session]);

  async function endConversation() {
    await session.end();
    setConfirmEnd(false);
  }

  return (
    <div className="grain care-room-bg flex min-h-dvh flex-col overflow-hidden bg-background text-foreground">
      <a href="#main-content" className="focus-ring fixed left-3 top-3 z-50 -translate-y-24 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform focus-visible:translate-y-0">Skip To Main Content</a>
      <AppHeader />

      {session.error && (
        <div className="relative z-10 flex items-center justify-center gap-3 border-b border-destructive/25 bg-destructive/10 px-4 py-2 text-sm text-destructive" role="alert">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{session.error}</span>
          <button className="focus-ring rounded-sm font-semibold underline underline-offset-2" onClick={() => void session.retry()}>Try Again</button>
        </div>
      )}

      <main id="main-content" className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="relative flex min-h-[37rem] flex-1 flex-col items-center justify-between overflow-hidden px-5 py-8 sm:px-8 lg:min-h-0 lg:py-10" aria-labelledby="care-room-title">
          <div className="w-full max-w-xl text-center">
            <div className="mb-4 flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              <ShieldCheck className="size-3.5" aria-hidden="true" /> Your Private Care Room
            </div>
            <h1 id="care-room-title" className="font-display text-[clamp(2.2rem,4.5vw,4.4rem)] font-medium leading-[0.98] tracking-[-0.035em] text-balance">
              Hello. How are you feeling today?
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">
              Speak freely. I’ll listen, explain simply, and help you decide what to do next.
            </p>
          </div>

          <div className="my-3 flex flex-1 flex-col items-center justify-center">
            <VitalHalo state={session.state} />
            <AnimatePresence mode="wait">
              <motion.p key={session.state} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="mt-14 max-w-sm text-center text-sm text-muted-foreground" aria-live="polite">
                {instructions[session.state]}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="flex w-full max-w-md flex-col items-center">
            <div className="flex items-center gap-3">
              <Button variant="secondary" size="icon" onClick={session.toggleMute} aria-label={session.isMuted ? "Turn assistant voice on" : "Mute assistant voice"}>
                {session.isMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              </Button>
              <Button
                size="largeIcon"
                onClick={() => void session.toggleMicrophone()}
                disabled={session.state === "connecting" || session.state === "reconnecting"}
                aria-label={session.state === "listening" ? "Finish speaking" : session.state === "speaking" ? "Microphone active; speak to interrupt" : "Start talking"}
                className={session.state === "listening" ? "bg-warning text-accent-foreground hover:bg-warning/90" : "shadow-sm"}
              >
                {session.state === "listening" ? <MicOff className="size-6" aria-hidden="true" /> : <Mic className="size-6" aria-hidden="true" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setConfirmEnd(true)} aria-label="End conversation">
                <PhoneOff aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-3 flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
              <Keyboard className="hidden size-3.5 sm:block" aria-hidden="true" />
              <span>{session.isConnected ? "Tap To Speak Or Interrupt" : "Start Talking"}</span>
              <span className="hidden sm:inline">· Space</span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[0.68rem] text-muted-foreground">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Not A Replacement For A Doctor
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              Emergency? <span className="font-semibold text-foreground underline decoration-destructive underline-offset-2">Call Local Services</span>
            </span>
          </div>
          <PipelineDebugPanel session={session} />
        </section>

        <ConversationRail session={session} />
      </main>

      <AnimatePresence>
        {confirmEnd && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-background/75 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.currentTarget === event.target && setConfirmEnd(false)}>
            <motion.section role="dialog" aria-modal="true" aria-labelledby="end-title" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-sm">
              <h2 id="end-title" className="text-lg font-semibold">End This Conversation?</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">This clears the transcript and care summary from this device.</p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setConfirmEnd(false)}>Keep Talking</Button>
                <Button variant="destructive" onClick={() => void endConversation()}>End Conversation</Button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
