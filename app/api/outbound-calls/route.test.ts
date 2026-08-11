import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/outbound-calls/route";

const originalEnvironment = { ...process.env };

describe("POST /api/outbound-calls", () => {
  beforeEach(() => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "APIexample";
    process.env.LIVEKIT_API_SECRET = "a-secure-livekit-secret";
    process.env.LIVEKIT_AGENT_NAME = "v-health";
    process.env.OUTBOUND_OPERATOR_TOKEN = "operator-token-123";
  });

  afterEach(() => {
    process.env = { ...originalEnvironment };
  });

  it("reports the missing web configuration without requiring a phone trunk", async () => {
    delete process.env.OUTBOUND_OPERATOR_TOKEN;
    const response = await POST(new NextRequest("http://localhost/api/outbound-calls", {
      method: "POST",
      body: "{}",
    }));

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toContain("OUTBOUND_OPERATOR_TOKEN");
    expect(body.error).not.toContain("trunk");
  });

  it("rejects a request before parsing its body when operator authentication fails", async () => {
    const response = await POST(new NextRequest("http://localhost/api/outbound-calls", {
      method: "POST",
      body: JSON.stringify({ destination: "+919876543210" }),
    }));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("incorrect") });
  });

  it("normalizes malformed JSON without dispatching a call", async () => {
    const response = await POST(new NextRequest("http://localhost/api/outbound-calls", {
      method: "POST",
      headers: { Authorization: "Bearer operator-token-123" },
      body: "{not-json",
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "invalid" });
  });
});
