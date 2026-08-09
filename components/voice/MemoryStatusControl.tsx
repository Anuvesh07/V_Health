"use client";

import { CircleUserRound, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Ref } from "react";
import type { MemoryStatus } from "@/types/conversation";

const memoryLabels: Record<MemoryStatus, string> = {
  inactive: "Private Memory",
  checking: "Checking Memory…",
  new: "New Caller",
  recognized: "Welcome Back",
  "consent-pending": "Waiting For Permission",
  saved: "Remembered",
  forgotten: "Forgotten",
  unavailable: "Memory Unavailable",
};

export function memoryStatusLabel(status: MemoryStatus) {
  return memoryLabels[status];
}

export function MemoryStatusControl({
  status,
  canForget = false,
  onForget,
  disabled = false,
  triggerRef,
}: {
  status: MemoryStatus;
  canForget?: boolean;
  onForget?: () => void;
  disabled?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const label = memoryStatusLabel(status);
  const icon = status === "unavailable"
    ? <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
    : status === "new" || status === "inactive" || status === "checking"
      ? <CircleUserRound className="size-4 shrink-0" aria-hidden="true" />
      : <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />;
  const className = [
    "focus-ring flex min-h-11 min-w-0 max-w-44 items-center gap-2 rounded-md border px-3 text-xs font-semibold disabled:pointer-events-none disabled:opacity-50",
    "border-border bg-card text-foreground",
    canForget ? "hover:border-primary/45 hover:bg-primary/5" : "cursor-default",
    status === "unavailable" ? "text-destructive" : "",
  ].join(" ");

  if (canForget && onForget) {
    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          className={className}
          onClick={onForget}
          disabled={disabled}
          aria-label={`${label}. Forget What V Remembers`}
          title="Forget What V Remembers"
        >
          {icon}
          <span className="truncate">{label}</span>
        </button>
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{label}</span>
      </>
    );
  }

  return (
    <div className={className} role="status" aria-live="polite" aria-atomic="true">
      {icon}
      <span className="truncate">{label}</span>
    </div>
  );
}
