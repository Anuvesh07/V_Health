"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  humanHelpStatuses,
  type HumanHelpRecord,
} from "@/lib/human-help";

type StatusFilter = "all" | HumanHelpRecord["status"];

const statusLabel: Record<HumanHelpRecord["status"], string> = {
  open: "Open",
  "in-progress": "In progress",
  resolved: "Resolved",
};

const reasonLabel: Record<HumanHelpRecord["reason"], string> = {
  "red-flag-symptom": "Red-flag symptom",
  "diagnosis-request": "Diagnosis request",
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function HumanHelpDashboard() {
  const [tokenInput, setTokenInput] = useState("");
  const [activeToken, setActiveToken] = useState("");
  const [requests, setRequests] = useState<HumanHelpRecord[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("open");
  const [checkedAt, setCheckedAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const visibleRequests = useMemo(
    () => requests.filter((request) => filter === "all" || request.status === filter),
    [filter, requests],
  );
  const openCount = requests.filter((request) => request.status === "open").length;
  const emergencyCount = requests.filter(
    (request) => request.status !== "resolved" && request.urgency === "emergency",
  ).length;

  async function loadRequests(token: string) {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/human-help", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = (await response.json()) as {
        requests?: HumanHelpRecord[];
        checkedAt?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || "Requests could not be loaded.");
      setRequests(result.requests ?? []);
      setCheckedAt(result.checkedAt ?? new Date().toISOString());
      setActiveToken(token);
      setTokenInput("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Requests could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadRequests(tokenInput);
  }

  async function updateStatus(request: HumanHelpRecord, status: HumanHelpRecord["status"]) {
    if (status === request.status) return;
    setUpdating(request.referenceId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/human-help", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          referenceId: request.referenceId,
          revision: request.revision,
          status,
        }),
      });
      const result = (await response.json()) as { request?: HumanHelpRecord; error?: string };
      if (!response.ok || !result.request) {
        throw new Error(result.error || "Status could not be updated.");
      }
      setRequests((current) =>
        current.map((item) =>
          item.referenceId === result.request?.referenceId ? result.request : item,
        ),
      );
      setNotice(`${request.referenceId} moved to ${statusLabel[status]}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Status could not be updated.");
    } finally {
      setUpdating("");
    }
  }

  if (!activeToken) {
    return (
      <section className="max-w-xl rounded-xl border border-border/80 bg-card/95 p-5 shadow-[0_24px_70px_-46px_oklch(0.2_0.04_180)] sm:p-7">
        <div className="flex items-start gap-3 border-b border-border/70 pb-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <LockKeyhole aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight">Unlock the handoff ledger</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Requests contain a minimal consented summary. Operator access stays in memory only for this page.
            </p>
          </div>
        </div>
        <form className="mt-5 grid gap-4" onSubmit={unlock}>
          <div>
            <label htmlFor="human-help-token" className="mb-2 block text-sm font-semibold">
              Operator access code
            </label>
            <input
              id="human-help-token"
              name="operatorToken"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              minLength={32}
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              className="focus-ring h-12 w-full rounded-md border border-border bg-background px-3 text-base"
              aria-describedby="human-help-token-note"
            />
            <p id="human-help-token-note" className="mt-2 text-xs leading-5 text-muted-foreground">
              The code is sent only to the server and is not stored in your browser.
            </p>
          </div>
          <Button type="submit" disabled={loading} className="w-full sm:w-fit">
            {loading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
            {loading ? "Checking access…" : "View requests"}
          </Button>
        </form>
        <div className="mt-4 min-h-6" role={error ? "alert" : undefined} aria-live="polite">
          {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : null}
        </div>
      </section>
    );
  }

  return (
    <section className="grid gap-5" aria-busy={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Open" value={openCount} icon={<Clock3 aria-hidden="true" />} />
        <Metric label="Emergency open" value={emergencyCount} icon={<AlertTriangle aria-hidden="true" />} urgent={emergencyCount > 0} />
        <Metric label="Loaded" value={requests.length} icon={<UserRoundCheck aria-hidden="true" />} />
      </div>

      <div className="flex flex-col gap-3 border-y border-border/70 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" aria-label="Filter human-help requests">
          {(["open", "in-progress", "resolved", "all"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              aria-pressed={filter === status}
              className="focus-ring min-h-11 rounded-md border border-border px-3 text-sm font-semibold transition-colors hover:bg-secondary/65 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {status === "all" ? "All" : statusLabel[status]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => void loadRequests(activeToken)} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : ""} aria-hidden="true" /> Refresh
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setActiveToken("");
              setRequests([]);
              setCheckedAt("");
              setError("");
              setNotice("");
            }}
          >
            <LockKeyhole aria-hidden="true" /> Lock Dashboard
          </Button>
        </div>
      </div>

      <div className="min-h-6" role={error ? "alert" : undefined} aria-live="polite">
        {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : null}
        {!error && notice ? <p className="text-sm font-semibold text-primary">{notice}</p> : null}
        {!error && !notice && checkedAt ? (
          <p className="text-xs text-muted-foreground">Last checked <time dateTime={checkedAt}>{formatTime(checkedAt)}</time></p>
        ) : null}
      </div>

      {visibleRequests.length ? (
        <ol className="grid gap-4">
          {visibleRequests.map((request) => (
            <li key={request.referenceId}>
              <article className="rounded-xl border border-border/80 bg-card/95 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={request.urgency === "emergency"
                        ? "rounded-md bg-destructive/12 px-2 py-1 text-xs font-bold uppercase tracking-wide text-destructive"
                        : "rounded-md bg-warning/15 px-2 py-1 text-xs font-bold uppercase tracking-wide text-accent-foreground"}
                      >
                        {request.urgency}
                      </span>
                      <span className="text-xs font-bold text-muted-foreground">{reasonLabel[request.reason]}</span>
                    </div>
                    <h2 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight">{request.callerName}</h2>
                    <p className="mt-1 font-mono text-xs font-bold tracking-wide text-primary" translate="no">{request.referenceId}</p>
                  </div>
                  <div className="min-w-44">
                    <label htmlFor={`status-${request.referenceId}`} className="mb-1.5 block text-xs font-bold text-muted-foreground">
                      Request status
                    </label>
                    <select
                      id={`status-${request.referenceId}`}
                      value={request.status}
                      disabled={updating === request.referenceId}
                      onChange={(event) => void updateStatus(request, event.target.value as HumanHelpRecord["status"])}
                      className="focus-ring h-11 w-full rounded-md border border-border bg-background px-3 text-sm font-semibold"
                    >
                      {humanHelpStatuses.map((status) => <option key={status} value={status}>{statusLabel[status]}</option>)}
                    </select>
                  </div>
                </div>

                <dl className="mt-5 grid gap-4 border-t border-border/70 pt-5 sm:grid-cols-2">
                  <Detail term="What happened" description={request.summary} />
                  <Detail term="Already checked" description={request.alreadyChecked} />
                  <Detail term="Language" description={request.language === "unclear" ? "Not confirmed" : request.language} />
                  <Detail term="Preferred follow-up" description="In this app" />
                </dl>
                <footer className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Created <time dateTime={request.createdAt}>{formatTime(request.createdAt)}</time></span>
                  {request.occurrenceCount > 1 ? <span>Updated from {request.occurrenceCount} matching requests</span> : null}
                  {updating === request.referenceId ? <span className="inline-flex items-center gap-1"><LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> Saving status</span> : null}
                </footer>
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card/55 px-5 py-12 text-center">
          <CheckCircle2 className="mx-auto size-8 text-primary" aria-hidden="true" />
          <h2 className="mt-3 font-display text-2xl font-semibold">No {filter === "all" ? "" : statusLabel[filter].toLowerCase()} requests</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            The dashboard only receives a request after a qualifying conversation and explicit caller permission.
          </p>
        </div>
      )}
    </section>
  );
}

function Metric({ label, value, icon, urgent = false }: { label: string; value: number; icon: React.ReactNode; urgent?: boolean }) {
  return (
    <div className="rounded-xl border border-border/80 bg-card/90 p-4">
      <div className={urgent ? "text-destructive" : "text-primary"}>{icon}</div>
      <p className="mt-3 font-display text-3xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs font-bold text-muted-foreground">{label}</p>
    </div>
  );
}

function Detail({ term, description }: { term: string; description: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{term}</dt>
      <dd className="mt-1.5 text-sm leading-6">{description}</dd>
    </div>
  );
}
