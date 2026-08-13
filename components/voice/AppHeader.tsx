"use client";

import { useEffect, useState } from "react";
import type { Ref } from "react";
import { ChartNoAxesCombined, HandHelping, HeartPulse, Languages, LockKeyhole, Moon, PhoneOutgoing, Sun } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MemoryStatusControl } from "@/components/voice/MemoryStatusControl";
import type { VoiceMemory } from "@/types/conversation";

export function AppHeader({
  memory,
  onForgetMemory,
  forgetPending = false,
  forgetTriggerRef,
}: {
  memory: VoiceMemory;
  onForgetMemory: () => void;
  forgetPending?: boolean;
  forgetTriggerRef?: Ref<HTMLButtonElement>;
}) {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const stored = window.localStorage.getItem("v-health-theme");
    const nextDark = stored ? stored === "dark" : true;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
  }, []);

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("v-health-theme", next ? "dark" : "light");
  }

  return (
    <header className="relative z-20 flex h-16 min-w-0 shrink-0 items-center justify-between border-b border-border/70 px-4 sm:px-6">
      <a href="#main-content" className="focus-ring flex min-w-0 items-center gap-3 rounded-md" aria-label="V home">
        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-primary/40 bg-primary/10 text-primary" translate="no">
          <HeartPulse className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold" translate="no">V</span>
          <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
            <LockKeyhole className="size-3" aria-hidden="true" /> Private By Design
          </span>
        </span>
      </a>

      <div className="flex items-center gap-1.5">
        <div
          className="hidden h-11 items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-semibold text-foreground sm:flex"
          aria-label="Automatically detects English and Hindi"
          title="Speak naturally in English, Hindi, or both"
        >
          <Languages className="size-4 text-muted-foreground" aria-hidden="true" />
          English + हिंदी
        </div>
        <MemoryStatusControl
          status={memory.status}
          canForget={memory.canForget}
          onForget={onForgetMemory}
          disabled={forgetPending}
          triggerRef={forgetTriggerRef}
        />
        <a
          href="/human-help"
          className="focus-ring inline-flex size-11 min-h-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
          aria-label="Open human-help dashboard"
          title="Human-help dashboard"
        >
          <HandHelping className="size-4" aria-hidden="true" />
        </a>
        <a
          href="/analytics"
          className="focus-ring inline-flex size-11 min-h-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
          aria-label="Open call analytics dashboard"
          title="Call analytics dashboard"
        >
          <ChartNoAxesCombined className="size-4" aria-hidden="true" />
        </a>
        <a
          href="/outbound"
          className="focus-ring inline-flex size-11 min-h-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
          aria-label="Open outbound call console"
          title="Outbound call console"
        >
          <PhoneOutgoing className="size-4" aria-hidden="true" />
        </a>
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={isDark ? "Use light theme" : "Use dark theme"}>
          {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </Button>
      </div>
    </header>
  );
}
