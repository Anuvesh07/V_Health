import { describe, expect, it } from "vitest";
import { toHumanHelpRecord, updateHumanHelpStatusSchema } from "@/lib/human-help";

const validDocument = {
  reference_id: "VH-A1B2C3D4",
  caller_name: "Asha",
  reason: "diagnosis-request",
  summary: "The caller asked for a diagnosis that V cannot safely provide.",
  already_checked: "V applied the diagnosis boundary and offered professional human support.",
  urgency: "high",
  language: "english",
  follow_up_method: "in-app",
  status: "open",
  occurrence_count: 1,
  revision: 1,
  created_at: new Date("2026-08-12T10:00:00.000Z"),
  updated_at: new Date("2026-08-12T10:00:00.000Z"),
};

describe("human-help records", () => {
  it("maps only the bounded dashboard fields", () => {
    const record = toHumanHelpRecord({
      ...validDocument,
      _id: "private-deduplication-key",
      transcript: "must not escape",
    });
    expect(record).toMatchObject({ referenceId: "VH-A1B2C3D4", status: "open" });
    expect(record).not.toHaveProperty("_id");
    expect(record).not.toHaveProperty("transcript");
  });

  it("drops malformed database records instead of rendering them", () => {
    expect(toHumanHelpRecord({ ...validDocument, urgency: "low" })).toBeNull();
    expect(toHumanHelpRecord({ ...validDocument, reference_id: "unsafe" })).toBeNull();
  });

  it("accepts only optimistic bounded status updates", () => {
    expect(updateHumanHelpStatusSchema.safeParse({
      referenceId: "VH-A1B2C3D4",
      status: "in-progress",
      revision: 2,
    }).success).toBe(true);
    expect(updateHumanHelpStatusSchema.safeParse({
      referenceId: "VH-A1B2C3D4",
      status: "deleted",
      revision: 2,
    }).success).toBe(false);
  });
});
