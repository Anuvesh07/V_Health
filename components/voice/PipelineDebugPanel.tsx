"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { PipelineStage, VoiceSession } from "@/types/conversation";

const labels: Record<PipelineStage, string> = {
  microphone: "Microphone",
  stt: "Speech to text",
  ai: "AI request",
  tts: "Murf TTS",
  playback: "Audio playback",
};

const stages = Object.keys(labels) as PipelineStage[];

export function PipelineDebugPanel({ session }: { session: VoiceSession }) {
  const [open, setOpen] = useState(false);
  const hasPipelineError = stages.some(
    (stage) => session.diagnostics[stage].status === "error",
  );
  const isLive = session.isConnected && !session.error && !hasPipelineError;

  return (
    <section className="mt-4 w-full max-w-md rounded-lg border border-border/70 bg-card/55 text-left" aria-label="Voice pipeline status">
      <button
        type="button"
        className="focus-ring flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold hover:bg-accent/40"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="voice-connection-details"
      >
        <span>Voice Connection</span>
        <span className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 ${
              isLive
                ? "border-primary/35 bg-primary/10 text-primary"
                : session.error || hasPipelineError
                  ? "border-destructive/35 bg-destructive/10 text-destructive"
                  : "border-border bg-secondary/55 text-muted-foreground"
            }`}
            role="status"
            aria-live="polite"
          >
            <span
              className={`size-1.5 rounded-full ${
                isLive ? "bg-primary" : session.error || hasPipelineError ? "bg-destructive" : "bg-muted-foreground/60"
              }`}
              aria-hidden="true"
            />
            {isLive ? "Live" : "Offline"}
          </span>
          {open ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
        </span>
      </button>
      {open && (
        <div id="voice-connection-details" className="grid gap-1 border-t border-border/70 p-2">
          {stages.map((stage) => {
            const diagnostic = session.diagnostics[stage];
            return (
              <div key={stage} className="grid grid-cols-[0.55rem_7rem_1fr] items-center gap-2 rounded-md px-2 py-1.5 text-[0.68rem]">
                <span className={`size-2 rounded-full ${diagnostic.status === "error" ? "bg-destructive" : diagnostic.status === "active" || diagnostic.status === "checking" ? "animate-pulse bg-warning" : diagnostic.status === "ready" || diagnostic.status === "success" ? "bg-primary" : "bg-muted-foreground/35"}`} aria-hidden="true" />
                <span className="font-semibold">{labels[stage]}</span>
                <span className="truncate text-muted-foreground" title={diagnostic.detail}>{diagnostic.detail}</span>
              </div>
            );
          })}
          {session.interimTranscript && <p className="rounded-md bg-secondary/70 px-2 py-1.5 text-xs text-secondary-foreground">Hearing: “{session.interimTranscript}”</p>}
        </div>
      )}
    </section>
  );
}
