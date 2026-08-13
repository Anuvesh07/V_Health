import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChartNoAxesCombined, HeartPulse, LockKeyhole } from "lucide-react";
import { CallAnalyticsDashboard } from "@/components/analytics/CallAnalyticsDashboard";

export const metadata: Metadata = {
  title: "Call analytics | V Health",
  description: "Privacy-safe outcome analytics for V Health browser and SIP calls.",
};

export default function AnalyticsPage() {
  return (
    <div className="care-room-bg grain min-h-dvh bg-background">
      <header className="border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="focus-ring flex min-h-11 items-center gap-3 rounded-md" aria-label="V Health home">
            <span className="grid size-9 place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary">
              <HeartPulse className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-bold" translate="no">V Health</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="size-3" aria-hidden="true" /> Privacy-safe analytics</span>
            </span>
          </Link>
          <Link href="/" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-accent/60 hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden="true" /> Care room
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 sm:py-12">
        <div className="max-w-3xl">
          <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
            <ChartNoAxesCombined className="size-4" aria-hidden="true" /> Day 8 · Call analytics
          </p>
          <h1 className="text-balance font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            Did each conversation reach a safe next step?
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            Track real browser and SIP outcomes without exposing who called or what they said. A successful call completes safe guidance, a live care lookup, or a consented human-help handoff.
          </p>
        </div>
        <CallAnalyticsDashboard />
        <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
          This dashboard stores no names, destinations, symptoms, medical details, or conversation transcripts. Operational records use a non-identifying reference and bounded outcome categories only.
        </p>
      </main>
    </div>
  );
}
