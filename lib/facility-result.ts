import type { FacilityLookup, HealthFacility } from "@/types/conversation";

const statuses = new Set(["available", "none-found", "unavailable"]);

function isFacility(value: unknown): value is HealthFacility {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.name === "string"
    && typeof item.kind === "string"
    && typeof item.address === "string"
    && typeof item.distance_km === "number"
    && Number.isFinite(item.distance_km)
    && typeof item.latitude === "number"
    && Number.isFinite(item.latitude)
    && typeof item.longitude === "number"
    && Number.isFinite(item.longitude)
    && (item.last_updated_at === null || typeof item.last_updated_at === "string");
}

export function parseFacilityLookup(raw: string | undefined): FacilityLookup | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!statuses.has(String(value.status))) return null;
    const facilities = Array.isArray(value.facilities)
      ? value.facilities.filter(isFacility).slice(0, 3)
      : [];
    return {
      status: value.status as FacilityLookup["status"],
      query_location: typeof value.query_location === "string" ? value.query_location : undefined,
      resolved_location: typeof value.resolved_location === "string" ? value.resolved_location : undefined,
      checked_at: typeof value.checked_at === "string" ? value.checked_at : undefined,
      source: typeof value.source === "string" ? value.source : undefined,
      facilities,
      message: typeof value.message === "string" ? value.message : undefined,
    };
  } catch {
    return null;
  }
}
