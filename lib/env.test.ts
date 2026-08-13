import { afterEach, describe, expect, it } from "vitest";
import { getCallAnalyticsEnv, getHumanHelpEnv, getLiveKitEnv, getOutboundEnv } from "@/lib/env";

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

  it("requires MongoDB and a strong operator token for human help", () => {
    process.env.MONGODB_URI = "mongodb+srv://example.mongodb.net/v_health";
    process.env.HUMAN_HELP_OPERATOR_TOKEN = "3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h";
    expect(getHumanHelpEnv().success).toBe(true);

    process.env.MONGODB_URI = "https://not-mongodb.example";
    expect(getHumanHelpEnv().success).toBe(false);
  });

  it("can reuse the outbound operator token for a local Day 7 demo", () => {
    process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/v_health";
    delete process.env.HUMAN_HELP_OPERATOR_TOKEN;
    process.env.OUTBOUND_OPERATOR_TOKEN = "3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h";
    expect(getHumanHelpEnv().success).toBe(true);
  });

  it("rejects predictable Day 7 operator credentials", () => {
    process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/v_health";
    process.env.HUMAN_HELP_OPERATOR_TOKEN = "operator-token-123-operator-token-123";
    expect(getHumanHelpEnv().success).toBe(false);
  });

  it("configures public privacy-safe call analytics with MongoDB only", () => {
    process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/v_health";
    expect(getCallAnalyticsEnv().success).toBe(true);
  });

  it("rejects a missing analytics database", () => {
    delete process.env.MONGODB_URI;
    expect(getCallAnalyticsEnv().success).toBe(false);
  });
});
