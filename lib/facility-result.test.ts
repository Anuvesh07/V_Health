import { describe, expect, it } from "vitest";
import { parseFacilityLookup } from "@/lib/facility-result";

describe("parseFacilityLookup", () => {
  it("accepts a bounded live result", () => {
    const result = parseFacilityLookup(JSON.stringify({
      status: "available",
      checked_at: "2026-08-10T10:30:00+00:00",
      facilities: [{
        name: "Community Health Centre",
        kind: "clinic",
        address: "Main Road",
        distance_km: 1.4,
        latitude: 12.9,
        longitude: 77.6,
        last_updated_at: null,
      }],
    }));
    expect(result?.facilities[0].name).toBe("Community Health Centre");
  });

  it("rejects malformed JSON and malformed facilities", () => {
    expect(parseFacilityLookup("not-json")).toBeNull();
    expect(parseFacilityLookup(JSON.stringify({ status: "invented", facilities: [] }))).toBeNull();
    expect(parseFacilityLookup(JSON.stringify({
      status: "available",
      facilities: [{ name: "Missing coordinates" }],
    }))?.facilities).toEqual([]);
  });
});
