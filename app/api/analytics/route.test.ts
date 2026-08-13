import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const aggregateMock = vi.fn();
const collectionMock = vi.fn(() => ({ aggregate: aggregateMock }));
const dbMock = vi.fn(() => ({ collection: collectionMock }));

vi.mock("@/lib/mongodb", async () => {
  const actual = await vi.importActual<typeof import("@/lib/mongodb")>("@/lib/mongodb");
  return {
    ...actual,
    getMongoClient: vi.fn(async () => ({ db: dbMock })),
  };
});

import { GET } from "@/app/api/analytics/route";

const originalEnvironment = { ...process.env };

describe("/api/analytics", () => {
  beforeEach(() => {
    process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/v_health";
    process.env.MONGODB_DATABASE = "v_health";
    process.env.MONGODB_CALL_ANALYTICS_COLLECTION = "call_analytics";
    aggregateMock.mockReset();
    collectionMock.mockClear();
    dbMock.mockClear();
  });

  afterEach(() => {
    process.env = { ...originalEnvironment };
  });

  it("rejects invalid bounded filters", async () => {
    const response = await GET(new NextRequest("http://localhost/api/analytics?days=365"));
    expect(response.status).toBe(400);
    expect(dbMock).not.toHaveBeenCalled();
  });

  it("returns real aggregate metrics and privacy-safe recent calls", async () => {
    aggregateMock.mockReturnValue({
      toArray: vi.fn(async () => [{
        metrics: [{ totalCalls: 3, successfulCalls: 2, failedCalls: 1 }],
        recentCalls: [{
          public_id: "VC-A1B2C3D4",
          channel: "browser",
          outcome: "successful",
          success_reason: "safe-guidance",
          failure_type: null,
          language: "english",
          user_turn_count: 2,
          duration_seconds: 42,
          started_at: new Date("2026-08-13T10:00:00Z"),
          ended_at: new Date("2026-08-13T10:00:42Z"),
          transcript: "must not escape",
        }],
      }]),
    });

    const response = await GET(new NextRequest(
      "http://localhost/api/analytics?days=7&channel=browser&language=english",
    ));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.metrics).toEqual({
      totalCalls: 3,
      successfulCalls: 2,
      failedCalls: 1,
      successRate: 66.7,
    });
    expect(body.recentCalls[0]).not.toHaveProperty("transcript");
    expect(collectionMock).toHaveBeenCalledWith("call_analytics");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
