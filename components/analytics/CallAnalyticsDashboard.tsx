"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleX,
  Clock3,
  Globe2,
  Headphones,
  Laptop,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  callAnalyticsResponseSchema,
  type AnalyticsQuery,
  type CallAnalyticsRecord,
  type CallAnalyticsResponse,
} from "@/lib/call-analytics";

const initialQuery: AnalyticsQuery = { days: "30", channel: "all", language: "all" };

const successLabels: Record<NonNullable<CallAnalyticsRecord["successReason"]>, string> = {
  "safe-guidance": "Safe guidance delivered",
  "live-care-lookup": "Live care lookup completed",
  "human-help": "Human-help request created",
};

const failureLabels: Record<NonNullable<CallAnalyticsRecord["failureType"]>, string> = {
  "no-response": "No caller response",
  incomplete: "Care step incomplete",
  "provider-error": "Voice provider error",
  "tool-error": "Tool unavailable",
  "no-answer": "No answer",
  busy: "Line busy",
  voicemail: "Reached voicemail",
  "immediate-hangup": "Immediate hang-up",
  "setup-error": "Call setup failed",
  "opt-out": "Caller opted out",
  "wrong-person": "Wrong person",
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export function CallAnalyticsDashboard() {
  const [query, setQuery] = useState<AnalyticsQuery>(initialQuery);
  const [data, setData] = useState<CallAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);

  const loadAnalytics = useCallback(async (nextQuery: AnalyticsQuery) => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams(nextQuery);
      const response = await fetch(`/api/analytics?${params.toString()}`, { cache: "no-store" });
      const result = await response.json() as unknown;
      if (!response.ok) {
        const message = typeof result === "object" && result && "error" in result
          ? String(result.error)
          : "Call analytics could not be loaded.";
        throw new Error(message);
      }
      const parsed = callAnalyticsResponseSchema.safeParse(result);
      if (!parsed.success) throw new Error("The analytics response could not be verified safely.");
      if (requestId !== requestIdRef.current) return;
      setData(parsed.data);
    } catch (cause) {
      if (requestId !== requestIdRef.current) return;
      setError(cause instanceof Error ? cause.message : "Call analytics could not be loaded.");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(initialQuery);
  }, [loadAnalytics]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void loadAnalytics(query);
    };
    const timer = window.setInterval(refresh, 10_000);
    return () => window.clearInterval(timer);
  }, [loadAnalytics, query]);

  function applyQuery(nextQuery: AnalyticsQuery) {
    setQuery(nextQuery);
    void loadAnalytics(nextQuery);
  }

  if (!data) {
    return (
      <section className="rounded-xl border border-border/80 bg-card/90 px-5 py-12 text-center" aria-busy={loading}>
        <Activity className="mx-auto size-8 animate-pulse text-primary motion-reduce:animate-none" aria-hidden="true" />
        <h2 className="mt-3 font-display text-2xl font-semibold">Loading real call outcomes</h2>
        {error ? (
          <div role="alert" className="mx-auto mt-3 max-w-lg">
            <p className="text-sm font-semibold text-destructive">{error}</p>
            <Button className="mt-4" onClick={() => void loadAnalytics(query)}>Try again</Button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Reading privacy-safe metrics from MongoDB…</p>
        )}
      </section>
    );
  }

  const { metrics, recentCalls } = data;

  return (
    <section className="grid gap-6" aria-busy={loading}>
      <div className="grid gap-3 md:grid-cols-3">
        <MetricCard
          label="Total calls"
          value={metrics.totalCalls}
          note="Completed browser and SIP sessions"
          icon={<Headphones aria-hidden="true" />}
        />
        <MetricCard
          label="Successful calls"
          value={metrics.successfulCalls}
          note="Reached a defined care outcome"
          icon={<CheckCircle2 aria-hidden="true" />}
          tone="success"
        />
        <MetricCard
          label="Failed calls"
          value={metrics.failedCalls}
          note="Ended before a care outcome"
          icon={<CircleX aria-hidden="true" />}
          tone="failure"
        />
      </div>

      <div className="rounded-xl border border-border/80 bg-card/90 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Care pathway completion</p>
            <p className="mt-1 font-display text-4xl font-semibold tabular-nums sm:text-5xl">{metrics.successRate}%</p>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Success means V completed safe guidance, a live care lookup, or a consented human-help handoff.
          </p>
        </div>
        <div className="mt-5 h-3 overflow-hidden rounded-full bg-muted" aria-label={`${metrics.successRate}% success rate`} role="img">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${metrics.successRate}%` }}
          />
        </div>
        <div className="mt-2 flex justify-between text-[0.68rem] font-bold uppercase tracking-wide text-muted-foreground" aria-hidden="true">
          <span>Started</span><span>Care outcome reached</span>
        </div>
      </div>

      <div className="grid gap-4 border-y border-border/70 py-5 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="grid gap-3 sm:grid-cols-3">
          <FilterSelect
            id="analytics-days"
            label="Time period"
            value={query.days}
            onChange={(days) => applyQuery({ ...query, days: days as AnalyticsQuery["days"] })}
            options={[["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"]]}
          />
          <FilterSelect
            id="analytics-channel"
            label="Channel"
            value={query.channel}
            onChange={(channel) => applyQuery({ ...query, channel: channel as AnalyticsQuery["channel"] })}
            options={[["all", "All channels"], ["browser", "Browser"], ["sip", "SIP"]]}
          />
          <FilterSelect
            id="analytics-language"
            label="Language"
            value={query.language}
            onChange={(language) => applyQuery({ ...query, language: language as AnalyticsQuery["language"] })}
            options={[["all", "All languages"], ["english", "English"], ["hindi", "Hindi"], ["hinglish", "Hinglish"], ["unclear", "Not detected"]]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => void loadAnalytics(query)} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : ""} aria-hidden="true" /> Refresh
          </Button>
        </div>
      </div>

      <div className="min-h-6" role={error ? "alert" : undefined} aria-live="polite">
        {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : (
          <p className="text-xs text-muted-foreground">
            Live refresh every 10 seconds · Last checked <time dateTime={data.checkedAt}>{formatTime(data.checkedAt)}</time>
          </p>
        )}
      </div>

      <div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Privacy-safe history</p>
            <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight">Recent call outcomes</h2>
          </div>
          <Activity className="hidden size-7 text-primary sm:block" aria-hidden="true" />
        </div>

        {recentCalls.length ? (
          <ol className="mt-4 overflow-hidden rounded-xl border border-border/80 bg-card/80">
            {recentCalls.map((call) => <CallRow key={call.publicId} call={call} />)}
          </ol>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-border bg-card/55 px-5 py-12 text-center">
            <Clock3 className="mx-auto size-8 text-primary" aria-hidden="true" />
            <h3 className="mt-3 font-display text-2xl font-semibold">No calls in this view</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              End a browser or SIP conversation, then refresh. The first real outcome will appear here.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function MetricCard({
  label,
  value,
  note,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: number;
  note: string;
  icon: React.ReactNode;
  tone?: "neutral" | "success" | "failure";
}) {
  const color = tone === "failure" ? "text-destructive" : "text-primary";
  return (
    <article className="rounded-xl border border-border/80 bg-card/90 p-5">
      <div className={`flex items-center justify-between ${color}`}>
        <span className="text-xs font-bold uppercase tracking-[0.12em]">{label}</span>
        {icon}
      </div>
      <p className="mt-5 font-display text-5xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{note}</p>
    </article>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<readonly [string, string]>;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold text-muted-foreground">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="focus-ring h-11 w-full rounded-md border border-border bg-background px-3 text-sm font-semibold"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>{optionLabel}</option>
        ))}
      </select>
    </div>
  );
}

function CallRow({ call }: { call: CallAnalyticsRecord }) {
  const successful = call.outcome === "successful";
  const detail = successful && call.successReason
    ? successLabels[call.successReason]
    : call.failureType
      ? failureLabels[call.failureType]
      : "Outcome unavailable";
  return (
    <li className="grid gap-3 border-b border-border/70 p-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={successful
            ? "rounded-md bg-primary/12 px-2 py-1 text-xs font-bold text-primary"
            : "rounded-md bg-destructive/12 px-2 py-1 text-xs font-bold text-destructive"}
          >
            {successful ? "Successful" : "Failed"}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
            {call.channel === "browser" ? <Laptop className="size-3.5" aria-hidden="true" /> : <Headphones className="size-3.5" aria-hidden="true" />}
            {call.channel === "browser" ? "Browser" : "SIP"}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold capitalize text-muted-foreground">
            <Globe2 className="size-3.5" aria-hidden="true" /> {call.language === "unclear" ? "Not detected" : call.language}
          </span>
        </div>
        <p className="mt-2 text-sm font-semibold">{detail}</p>
        <p className="mt-1 font-mono text-[0.68rem] font-bold tracking-wide text-muted-foreground" translate="no">{call.publicId}</p>
      </div>
      <div className="text-left text-xs leading-5 text-muted-foreground sm:text-right">
        <p><time dateTime={call.endedAt}>{formatTime(call.endedAt)}</time></p>
        <p>{formatDuration(call.durationSeconds)} · {call.userTurnCount} caller {call.userTurnCount === 1 ? "turn" : "turns"}</p>
      </div>
    </li>
  );
}
