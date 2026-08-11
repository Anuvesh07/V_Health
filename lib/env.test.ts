import { afterEach, describe, expect, it } from "vitest";
import { getLiveKitEnv, getOutboundEnv } from "@/lib/env";

const original = { ...process.env };

afterEach(() => {
  process.env = { ...original };
});

describe("getLiveKitEnv", () => {
  it("accepts real-looking LiveKit project credentials", () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "APIexample";
    process.env.LIVEKIT_API_SECRET = "a-secure-livekit-secret";
    expect(getLiveKitEnv().success).toBe(true);
  });

  it("rejects a Murf key in the LiveKit key slot", () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "ap2_murf-key";
    process.env.LIVEKIT_API_SECRET = "a-secure-livekit-secret";
    expect(getLiveKitEnv().success).toBe(false);
  });

  it("rejects example placeholders", () => {
    process.env.LIVEKIT_URL = "wss://your-project.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "your_livekit_api_key";
    process.env.LIVEKIT_API_SECRET = "your_livekit_api_secret";
    expect(getLiveKitEnv().success).toBe(false);
  });

  it("requires a strong operator token for outbound dispatch authorization", () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "APIexample";
    process.env.LIVEKIT_API_SECRET = "a-secure-livekit-secret";
    process.env.OUTBOUND_OPERATOR_TOKEN = "a-long-local-operator-code";
    expect(getOutboundEnv().success).toBe(true);

    process.env.OUTBOUND_OPERATOR_TOKEN = "short";
    expect(getOutboundEnv().success).toBe(false);
  });
});
