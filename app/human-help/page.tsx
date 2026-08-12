import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, HeartHandshake, HeartPulse, LockKeyhole } from "lucide-react";
import { HumanHelpDashboard } from "@/components/human-help/HumanHelpDashboard";

export const metadata: Metadata = {
  title: "Human help | V Health",
  description: "Protected V Health handoff ledger for consented human-help requests.",
};

export default function HumanHelpPage() {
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
              <span className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="size-3" aria-hidden="true" /> Protected handoffs</span>
            </span>
          </Link>
          <Link href="/" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-accent/60 hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden="true" /> Care room
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto grid max-w-5xl gap-7 px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-2xl">
          <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary"><HeartHandshake className="size-4" aria-hidden="true" /> Day 7 · Human help</p>
          <h1 className="text-balance font-display text-4xl font-semibold tracking-tight sm:text-5xl">A clear handoff, not a transcript.</h1>
          <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
            Review consented requests for red-flag symptoms and diagnosis support. Each record keeps only the details a human needs to decide the next step.
          </p>
        </div>
        <HumanHelpDashboard />
        <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
          Emergency requests do not replace local emergency services. The caller is told to seek immediate help before V asks permission to create a handoff.
        </p>
      </main>
    </div>
  );
}
