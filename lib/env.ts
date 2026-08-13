import { z } from "zod";

export const liveKitEnvSchema = z.object({
  LIVEKIT_URL: z.string().url().refine((value) => value.startsWith("ws") && !value.includes("your-project"), "Must be your LiveKit WebSocket URL"),
  LIVEKIT_API_KEY: z.string().min(1).refine((value) => !value.startsWith("ap2_") && !value.startsWith("your_"), "Must be a LiveKit key, not a Murf key"),
  LIVEKIT_API_SECRET: z.string().min(1).refine((value) => !value.startsWith("your_"), "Must be your LiveKit API secret"),
  LIVEKIT_AGENT_NAME: z.string().min(1).default("v-health"),
});

const outboundEnvSchema = liveKitEnvSchema.extend({
  OUTBOUND_OPERATOR_TOKEN: z.string().min(16, "Use an operator token with at least 16 characters."),
});

const humanHelpEnvSchema = z.object({
  MONGODB_URI: z.string().min(1).refine(
    (value) => value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
    "Must be a MongoDB connection string.",
  ),
  MONGODB_DATABASE: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).default("v_health"),
  MONGODB_HUMAN_HELP_COLLECTION: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).default("human_help_requests"),
  HUMAN_HELP_OPERATOR_TOKEN: z.string()
    .min(32, "Use a random operator token with at least 32 characters.")
    .refine(
      (value) => !/(?:your_|change.?me|example|password|operator-token)/i.test(value),
      "Replace placeholder or predictable operator tokens.",
    ),
});

const callAnalyticsEnvSchema = z.object({
  MONGODB_URI: z.string().min(1).refine(
    (value) => value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
    "Must be a MongoDB connection string.",
  ),
  MONGODB_DATABASE: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).default("v_health"),
  MONGODB_CALL_ANALYTICS_COLLECTION: z.string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .default("call_analytics"),
});

export function getLiveKitEnv() {
  return liveKitEnvSchema.safeParse({
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
    LIVEKIT_AGENT_NAME: process.env.LIVEKIT_AGENT_NAME ?? "v-health",
  });
}

export function getOutboundEnv() {
  return outboundEnvSchema.safeParse({
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
    LIVEKIT_AGENT_NAME: process.env.LIVEKIT_AGENT_NAME ?? "v-health",
    OUTBOUND_OPERATOR_TOKEN: process.env.OUTBOUND_OPERATOR_TOKEN,
  });
}

export function getHumanHelpEnv() {
  return humanHelpEnvSchema.safeParse({
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DATABASE: process.env.MONGODB_DATABASE ?? "v_health",
    MONGODB_HUMAN_HELP_COLLECTION:
      process.env.MONGODB_HUMAN_HELP_COLLECTION ?? "human_help_requests",
    HUMAN_HELP_OPERATOR_TOKEN:
      process.env.HUMAN_HELP_OPERATOR_TOKEN ?? process.env.OUTBOUND_OPERATOR_TOKEN,
  });
}

export function getCallAnalyticsEnv() {
  return callAnalyticsEnvSchema.safeParse({
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DATABASE: process.env.MONGODB_DATABASE ?? "v_health",
    MONGODB_CALL_ANALYTICS_COLLECTION:
      process.env.MONGODB_CALL_ANALYTICS_COLLECTION ?? "call_analytics",
  });
}
