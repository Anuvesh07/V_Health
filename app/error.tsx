"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 text-foreground">
      <section className="max-w-md rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-destructive">Connection Interrupted</p>
        <h1 className="font-display text-3xl text-balance">Your conversation is still safe.</h1>
        <p className="mt-3 text-sm text-pretty text-muted-foreground">
          Reload the care room to reconnect. If this keeps happening, check your internet connection.
        </p>
        <Button className="mt-6" onClick={reset}>
          <RotateCcw aria-hidden="true" /> Try Again
        </Button>
      </section>
    </main>
  );
}
