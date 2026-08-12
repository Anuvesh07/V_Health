import { z } from "zod";

export const humanHelpStatuses = ["open", "in-progress", "resolved"] as const;
export const humanHelpUrgencies = ["high", "emergency"] as const;
export const humanHelpReasons = ["red-flag-symptom", "diagnosis-request"] as const;
export const humanHelpLanguages = ["english", "hindi", "hinglish", "unclear"] as const;

export const humanHelpRecordSchema = z.object({
  referenceId: z.string().regex(/^VH-[A-F0-9]{8}$/),
  callerName: z.string().min(1).max(80),
  reason: z.enum(humanHelpReasons),
  summary: z.string().min(1).max(240),
  alreadyChecked: z.string().min(1).max(240),
  urgency: z.enum(humanHelpUrgencies),
  language: z.enum(humanHelpLanguages),
  followUpMethod: z.literal("in-app"),
  status: z.enum(humanHelpStatuses),
  occurrenceCount: z.number().int().positive(),
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const updateHumanHelpStatusSchema = z.object({
  referenceId: z.string().regex(/^VH-[A-F0-9]{8}$/),
  status: z.enum(humanHelpStatuses),
  revision: z.number().int().positive(),
});

export type HumanHelpRecord = z.infer<typeof humanHelpRecordSchema>;

type HumanHelpDocument = Record<string, unknown>;

function isoDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString();
  return null;
}

export function toHumanHelpRecord(document: HumanHelpDocument): HumanHelpRecord | null {
  const candidate = {
    referenceId: document.reference_id,
    callerName: document.caller_name,
    reason: document.reason,
    summary: document.summary,
    alreadyChecked: document.already_checked,
    urgency: document.urgency,
    language: document.language,
    followUpMethod: document.follow_up_method,
    status: document.status,
    occurrenceCount: document.occurrence_count,
    revision: document.revision,
    createdAt: isoDate(document.created_at),
    updatedAt: isoDate(document.updated_at),
  };
  const parsed = humanHelpRecordSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
