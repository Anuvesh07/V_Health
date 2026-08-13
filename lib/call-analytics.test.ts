import { describe, expect, it } from "vitest";
import { analyticsMatch, toCallAnalyticsRecord } from "@/lib/call-analytics";

describe("call analytics data boundary", () => {
  it("returns only privacy-safe dashboard fields", () => {
    const record = toCallAnalyticsRecord({
      public_id: "VC-A1B2C3D4",
      channel: "browser",
      outcome: "successful",
      success_reason: "safe-guidance",
      failure_type: null,
      language: "english",
      user_turn_count: 2,
      duration_seconds: 54,
      started_at: new Date("2026-08-13T10:00:00Z"),
      ended_at: new Date("2026-08-13T10:00:54Z"),
      transcript: "must not escape",
      caller_name: "must not escape",
    });
    expect(record).toEqual({
      publicId: "VC-A1B2C3D4",
      channel: "browser",
      outcome: "successful",
      successReason: "safe-guidance",
      failureType: null,
      language: "english",
      userTurnCount: 2,
      durationSeconds: 54,
      startedAt: "2026-08-13T10:00:00.000Z",
      endedAt: "2026-08-13T10:00:54.000Z",
    });
    expect(record).not.toHaveProperty("transcript");
    expect(record).not.toHaveProperty("callerName");
  });

  it("builds bounded date, channel, and language filters", () => {
    const match = analyticsMatch(
      { days: "7", channel: "sip", language: "hindi" },
      new Date("2026-08-13T00:00:00Z"),
    );
    expect(match).toEqual({
      ended_at: { $gte: new Date("2026-08-06T00:00:00Z") },
      channel: "sip",
      language: "hindi",
    });
  });
});
