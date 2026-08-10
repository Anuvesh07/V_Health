"use client";

import { AlertTriangle, ChevronRight, HeartPulse, Home, MapPin, Stethoscope } from "lucide-react";
import type { HealthGuidance } from "@/types/conversation";
import { cn } from "@/lib/utils";

const urgencyCopy = {
  "self-care": { label: "Home Care", className: "bg-primary/12 text-primary border-primary/25" },
  "clinic-soon": { label: "Clinic Soon", className: "bg-warning/12 text-foreground border-warning/35" },
  urgent: { label: "Urgent Care", className: "bg-destructive/12 text-destructive border-destructive/25" },
};

export function HealthGuidanceCard({ guidance }: { guidance: HealthGuidance }) {
  const urgency = urgencyCopy[guidance.urgency];
  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <HeartPulse className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <h3 className="truncate text-sm font-semibold">{guidance.title}</h3>
        </div>
        <span className={cn("shrink-0 rounded-full border px-2 py-1 text-[0.68rem] font-bold uppercase tracking-wide", urgency.className)}>
          {urgency.label}
        </span>
      </header>

      {guidance.urgency === "urgent" && (
        <div className="flex gap-3 border-b border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p><strong>Act now.</strong> Call your local emergency number or go to the nearest emergency department.</p>
        </div>
      )}

      <div className="divide-y divide-border/70">
        <GuidanceRow icon={Stethoscope} title="What You Shared" items={guidance.symptoms} />
        <GuidanceRow icon={Home} title="What You Can Do Now" items={guidance.homeCare} />
        <div className="px-4 py-3">
          <p className="text-xs font-semibold text-foreground">When To Visit A Doctor</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{guidance.whenToVisit}</p>
        </div>
        <button type="button" className="focus-ring flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/30" aria-label="Find your nearest Primary Health Centre, coming soon">
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold">Nearby Government Care</span>
            <span className="block truncate text-xs text-muted-foreground">{guidance.nearbyCare}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </button>
      </div>
      <p className="border-t border-border bg-muted/20 px-4 py-2.5 text-[0.68rem] leading-relaxed text-muted-foreground">
        This guidance is informational and does not replace a doctor’s examination.
      </p>
    </article>
  );
}

function GuidanceRow({ icon: Icon, title, items }: { icon: typeof Home; title: string; items: string[] }) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-2">
        <Icon className="size-3.5 text-primary" aria-hidden="true" />
        <p className="text-xs font-semibold text-foreground">{title}</p>
      </div>
      <ul className="mt-2 space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
        {items.map((item) => <li key={item} className="list-disc pl-0.5 marker:text-primary">{item}</li>)}
      </ul>
    </div>
  );
}
