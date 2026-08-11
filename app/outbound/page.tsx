import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, HeartPulse, LockKeyhole } from "lucide-react";
import { OutboundCallConsole } from "@/components/outbound/OutboundCallConsole";

export const metadata: Metadata = {
  title: "Outbound calls | V Health",
  description: "Protected operator console for authorized V Health reminders and follow-ups.",
};

export default function OutboundCallsPage() {
  return (
    <div className="care-room-bg grain min-h-dvh bg-background">
      <header className="border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="focus-ring flex min-h-11 items-center gap-3 rounded-md" aria-label="V Health home">
            <span className="grid size-9 place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary">
              <HeartPulse className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-bold" translate="no">V Health</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="size-3" aria-hidden="true" /> Operator access</span>
            </span>
          </Link>
          <Link href="/" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-accent/60 hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden="true" /> Care room
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto grid max-w-5xl gap-7 px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-2xl">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">Day 6 · Outbound care</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Call with permission.</h1>
          <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
            Start an authorized health reminder or triage follow-up by phone or Linphone SIP. Every call opens with identity, purpose, and a clear way to stop future calls.
          </p>
        </div>
        <OutboundCallConsole />
        <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
          Operational safeguard: opt-outs and wrong-number reports are permanently suppressed before another outbound call can be placed.
        </p>
      </main>
    </div>
  );
}
