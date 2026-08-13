import { z } from "zod";

export const callChannels = ["browser", "sip"] as const;
export const callOutcomes = ["successful", "failed"] as const;
export const callSuccessReasons = ["safe-guidance", "live-care-lookup", "human-help"] as const;
export const callFailureTypes = [
  "no-response",
  "incomplete",
  "provider-error",
  "tool-error",
  "no-answer",
  "busy",
  "voicemail",
  "immediate-hangup",
  "setup-error",
  "opt-out",
  "wrong-person",
] as const;
export const callLanguages = ["english", "hindi", "hinglish", "unclear"] as const;

export const analyticsQuerySchema = z.object({
  days: z.enum(["7", "30", "90", "all"]).default("30"),
  channel: z.enum(["all", ...callChannels]).default("all"),
  language: z.enum(["all", ...callLanguages]).default("all"),
});

export const callAnalyticsRecordSchema = z.object({
  publicId: z.string().regex(/^VC-[A-F0-9]{8}$/),
  channel: z.enum(callChannels),
  outcome: z.enum(callOutcomes),
  successReason: z.enum(callSuccessReasons).nullable(),
  failureType: z.enum(callFailureTypes).nullable(),
  language: z.enum(callLanguages),
  userTurnCount: z.number().int().nonnegative(),
  durationSeconds: z.number().int().nonnegative(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
});

export const callAnalyticsResponseSchema = z.object({
  metrics: z.object({
    totalCalls: z.number().int().nonnegative(),
    successfulCalls: z.number().int().nonnegative(),
    failedCalls: z.number().int().nonnegative(),
    successRate: z.number().min(0).max(100),
  }),
  recentCalls: z.array(callAnalyticsRecordSchema).max(25),
  checkedAt: z.string().datetime(),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type CallAnalyticsRecord = z.infer<typeof callAnalyticsRecordSchema>;
export type CallAnalyticsResponse = z.infer<typeof callAnalyticsResponseSchema>;

function isoDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString();
  return null;
}

export function toCallAnalyticsRecord(document: Record<string, unknown>): CallAnalyticsRecord | null {
  const candidate = {
    publicId: document.public_id,
    channel: document.channel,
    outcome: document.outcome,
    successReason: document.success_reason ?? null,
    failureType: document.failure_type ?? null,
    language: document.language,
    userTurnCount: document.user_turn_count,
    durationSeconds: document.duration_seconds,
    startedAt: isoDate(document.started_at),
    endedAt: isoDate(document.ended_at),
  };
  const parsed = callAnalyticsRecordSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export function analyticsMatch(query: AnalyticsQuery, now = new Date()): Record<string, unknown> {
  const match: Record<string, unknown> = {};
  if (query.days !== "all") {
    match.ended_at = { $gte: new Date(now.valueOf() - Number(query.days) * 86_400_000) };
  }
  if (query.channel !== "all") match.channel = query.channel;
  if (query.language !== "all") match.language = query.language;
  return match;
}
