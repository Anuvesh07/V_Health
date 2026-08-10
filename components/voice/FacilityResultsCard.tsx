"use client";

import { AlertCircle, Building2, Clock3, ExternalLink, MapPin } from "lucide-react";
import type { FacilityLookup } from "@/types/conversation";

const checkedTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const listingDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const distance = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function FacilityResultsCard({ result }: { result: FacilityLookup }) {
  const checkedAt = result.checked_at ? new Date(result.checked_at) : null;
  const hasValidCheckedAt = checkedAt && !Number.isNaN(checkedAt.getTime());
  const isAvailable = result.status === "available" && result.facilities.length > 0;
  const noResults = result.status === "none-found";

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card shadow-sm" aria-live="polite">
      <header className="border-b border-border bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <h3 className="text-sm font-semibold">Nearby Care</h3>
          <span className="ml-auto rounded-full border border-primary/25 bg-primary/10 px-2 py-1 text-[0.68rem] font-bold uppercase tracking-wide text-primary">
            Live lookup
          </span>
        </div>
        {result.resolved_location ? (
          <p className="mt-1 truncate text-xs text-muted-foreground" title={result.resolved_location}>
            Near {result.resolved_location}
          </p>
        ) : null}
      </header>

      {isAvailable ? (
        <ol className="divide-y divide-border/70">
          {result.facilities.map((facility, index) => {
            const mapUrl = `https://www.openstreetmap.org/?mlat=${encodeURIComponent(facility.latitude)}&mlon=${encodeURIComponent(facility.longitude)}#map=17/${encodeURIComponent(facility.latitude)}/${encodeURIComponent(facility.longitude)}`;
            const lastUpdatedAt = facility.last_updated_at ? new Date(facility.last_updated_at) : null;
            const hasValidLastUpdatedAt = lastUpdatedAt && !Number.isNaN(lastUpdatedAt.getTime());
            return (
              <li key={`${facility.name}-${facility.latitude}-${facility.longitude}`} className="relative grid grid-cols-[2.75rem_minmax(0,1fr)] gap-3 px-4 py-3">
                <div className="flex flex-col items-center" aria-hidden="true">
                  <span className="grid size-8 place-items-center rounded-full border border-primary/25 bg-primary/10 text-xs font-bold tabular-nums text-primary">
                    {index + 1}
                  </span>
                  {index < result.facilities.length - 1 ? <span className="mt-1 min-h-4 w-px flex-1 bg-border" /> : null}
                </div>
                <div className="min-w-0">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{facility.name}</p>
                      <p className="mt-0.5 text-xs capitalize text-muted-foreground">{facility.kind}</p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">{distance.format(facility.distance_km)} km</span>
                  </div>
                  <p className="mt-2 break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{facility.address}</p>
                  {hasValidLastUpdatedAt ? (
                    <p className="mt-1 text-[0.68rem] text-muted-foreground">
                      Listing record last edited {listingDate.format(lastUpdatedAt)}
                    </p>
                  ) : null}
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md text-xs font-semibold text-foreground hover:text-primary"
                    aria-label={`Open ${facility.name} in OpenStreetMap (opens in a new tab)`}
                  >
                    Open map <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex gap-3 px-4 py-4">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{noResults ? "No Nearby Listings Found" : "Live Listings Unavailable"}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {result.message || (noResults
                ? "Try a larger nearby town or ask a local health helpline for the nearest option."
                : "Try again or call a local health helpline for directions.")}
            </p>
          </div>
        </div>
      )}

      <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border bg-muted/20 px-4 py-2.5 text-[0.68rem] leading-relaxed text-muted-foreground">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="focus-ring inline-flex min-h-6 items-center gap-1.5 rounded-sm hover:text-foreground"
          translate="no"
          aria-label="OpenStreetMap data attribution (opens in a new tab)"
        >
          <Building2 className="size-3" aria-hidden="true" /> OpenStreetMap listings <ExternalLink className="size-3" aria-hidden="true" />
        </a>
        {hasValidCheckedAt ? (
          <time className="inline-flex items-center gap-1.5" dateTime={checkedAt.toISOString()}>
            <Clock3 className="size-3" aria-hidden="true" /> Checked {checkedTime.format(checkedAt)}
          </time>
        ) : null}
        <span className="basis-full">Call ahead to confirm hours, services, and availability.</span>
      </footer>
    </article>
  );
}
