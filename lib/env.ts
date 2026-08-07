import { z } from "zod";

const liveKitEnvSchema = z.object({
  LIVEKIT_URL: z.string().url().refine((value) => value.startsWith("ws") && !value.includes("your-project"), "Must be your LiveKit WebSocket URL"),
  LIVEKIT_API_KEY: z.string().min(1).refine((value) => !value.startsWith("ap2_") && !value.startsWith("your_"), "Must be a LiveKit key, not a Murf key"),
  LIVEKIT_API_SECRET: z.string().min(1).refine((value) => !value.startsWith("your_"), "Must be your LiveKit API secret"),
  LIVEKIT_AGENT_NAME: z.string().min(1).default("v-health"),
});

export function getLiveKitEnv() {
  return liveKitEnvSchema.safeParse({
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
    LIVEKIT_AGENT_NAME: process.env.LIVEKIT_AGENT_NAME ?? "v-health",
  });
}
