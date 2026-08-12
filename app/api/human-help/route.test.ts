import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, PATCH } from "@/app/api/human-help/route";

const originalEnvironment = { ...process.env };

describe("/api/human-help", () => {
  beforeEach(() => {
    process.env.MONGODB_URI = "mongodb://127.0.0.1:1/v_health";
    process.env.MONGODB_DATABASE = "v_health";
    process.env.MONGODB_HUMAN_HELP_COLLECTION = "human_help_requests";
    process.env.HUMAN_HELP_OPERATOR_TOKEN = "3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h";
  });

  afterEach(() => {
    process.env = { ...originalEnvironment };
  });

  it("reports missing configuration before trying MongoDB", async () => {
    delete process.env.MONGODB_URI;
    const response = await GET(new NextRequest("http://localhost/api/human-help"));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("MONGODB_URI") });
  });

  it("rejects unauthenticated reads before trying MongoDB", async () => {
    const response = await GET(new NextRequest("http://localhost/api/human-help"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("rejects unauthenticated writes before parsing the body", async () => {
    const response = await PATCH(new NextRequest("http://localhost/api/human-help", {
      method: "PATCH",
      body: "{invalid-json",
    }));
    expect(response.status).toBe(401);
  });

  it("validates status updates before trying MongoDB", async () => {
    const response = await PATCH(new NextRequest("http://localhost/api/human-help", {
      method: "PATCH",
      headers: { Authorization: "Bearer 3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h" },
      body: JSON.stringify({ referenceId: "bad", status: "deleted", revision: 0 }),
    }));
    expect(response.status).toBe(400);
  });
});
