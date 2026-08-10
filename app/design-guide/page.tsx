import Link from "next/link";
import { ArrowLeft, Mic, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { VitalHalo } from "@/components/voice/VitalHalo";
import { HealthGuidanceCard } from "@/components/voice/HealthGuidanceCard";
import { MemoryStatusControl } from "@/components/voice/MemoryStatusControl";
import { FacilityResultsCard } from "@/components/voice/FacilityResultsCard";
import type { FacilityLookup, HealthGuidance, MemoryStatus, VoiceState } from "@/types/conversation";

const haloStates: VoiceState[] = [
  "idle",
  "connecting",
  "listening",
  "thinking",
  "speaking",
  "reconnecting",
  "ended",
  "error",
];

const memoryStates: MemoryStatus[] = [
  "checking",
  "new",
  "recognized",
  "consent-pending",
  "saved",
  "forgotten",
  "unavailable",
];

const exampleGuidance: HealthGuidance = {
  id: "guide",
  title: "Your Care Summary",
  symptoms: ["Mild fever", "Dry cough"],
  possibleCauses: ["Common infection"],
  homeCare: ["Rest and drink fluids", "Check temperature every 6 hours"],
  urgency: "clinic-soon",
  whenToVisit: "Visit a clinic if the fever rises or lasts more than 3 days.",
  nearbyCare: "Nearest Primary Health Centre",
};

const exampleFacilities: FacilityLookup = {
  status: "available",
  query_location: "Indiranagar, Bengaluru",
  resolved_location: "Indiranagar, Bengaluru, Karnataka, India",
  checked_at: "2026-08-10T10:30:00+00:00",
  source: "OpenStreetMap via Nominatim and Overpass",
  facilities: [
    { name: "Chinmaya Mission Hospital", kind: "hospital", address: "CMH Road, Indiranagar, Bengaluru", distance_km: 1.2, latitude: 12.978, longitude: 77.646, last_updated_at: "2026-07-18T08:12:04Z" },
    { name: "Sir C. V. Raman General Hospital", kind: "hospital", address: "80 Feet Road, Indiranagar, Bengaluru", distance_km: 2.4, latitude: 12.985, longitude: 77.66, last_updated_at: "2026-06-02T11:45:10Z" },
  ],
};

export default function DesignGuidePage() {
  return (
    <main className="min-h-dvh bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="focus-ring mb-8 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back To Care Room
        </Link>
        <header className="border-b border-border pb-7">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">Living Design System</p>
          <h1 className="mt-2 text-xl font-bold">V Interface Guide</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Foundations, primitives, product states, and compositions used by the Care Room.</p>
        </header>

        <Section title="Foundations">
          <SubSection title="Semantic Colors">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Background", "bg-background border-border"],
                ["Card", "bg-card border-border"],
                ["Primary", "bg-primary text-primary-foreground border-primary"],
                ["Warning", "bg-warning text-accent-foreground border-warning"],
                ["Destructive", "bg-destructive text-destructive-foreground border-destructive"],
                ["Muted", "bg-muted text-muted-foreground border-border"],
              ].map(([label, className]) => <div key={label} className={`flex h-20 items-end rounded-lg border p-3 text-xs font-semibold ${className}`}>{label}</div>)}
            </div>
          </SubSection>
          <SubSection title="Typography">
            <div className="space-y-4 rounded-xl border border-border bg-card p-5">
              <p className="font-display text-4xl">Calm begins with being heard.</p>
              <p className="text-xl font-bold">Page Title / Manrope Bold</p>
              <p className="text-sm">Body text explains one clear action in plain language.</p>
              <p className="text-xs text-muted-foreground">Metadata / 8:42 PM / PRIVATE BY DESIGN</p>
            </div>
          </SubSection>
        </Section>

        <Section title="Button Primitive">
          <SubSection title="Variants & States">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-5">
              <Button><Mic aria-hidden="true" /> Start Talking</Button>
              <Button variant="secondary">Keep Talking</Button>
              <Button variant="ghost">Open Settings</Button>
              <Button variant="destructive"><PhoneOff aria-hidden="true" /> End Conversation</Button>
              <Button disabled>Connecting…</Button>
            </div>
          </SubSection>
        </Section>

        <Section title="Vital Halo">
          <SubSection title="Voice States">
            <div className="grid overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2 xl:grid-cols-4">
              {haloStates.map((state) => <div key={state} className="grid min-h-64 place-items-center border-b border-border p-2 sm:odd:border-r"><VitalHalo state={state} /></div>)}
            </div>
          </SubSection>
        </Section>

        <Section title="Conversation States">
          <SubSection title="Empty, Ended & Recovery">
            <div className="grid gap-4 lg:grid-cols-3">
              <StateCard title="A Quiet Place For Your Words" copy="Your conversation will appear here after you start." action="Start Conversation" />
              <StateCard title="Conversation Ended" copy="Your transcript stays here until you start again." action="Start Again" />
              <StateCard title="Microphone Access Is Blocked" copy="Allow microphone access in this site’s browser controls, then try again." action="Try Again" destructive />
            </div>
          </SubSection>
          <SubSection title="Transcript Messages">
            <div className="max-w-md space-y-5 rounded-xl border border-border bg-card p-5">
              <article className="mr-5 min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">V</p>
                <p className="mt-1 break-words text-sm leading-7 [overflow-wrap:anywhere]">मैं आपकी बात सुन रही हूँ। Please बताइए कि दर्द कब शुरू हुआ?</p>
              </article>
              <article className="ml-10 min-w-0">
                <p className="text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">You</p>
                <p className="mt-1 break-words rounded-lg bg-secondary px-3.5 py-3 text-sm leading-relaxed text-secondary-foreground [overflow-wrap:anywhere]">मुझे कल से headache है।</p>
              </article>
            </div>
          </SubSection>
        </Section>

        <Section title="Health Guidance">
          <SubSection title="Clinic-Soon Composition">
            <div className="max-w-md"><HealthGuidanceCard guidance={exampleGuidance} /></div>
          </SubSection>
        </Section>

        <Section title="Live Facility Tool">
          <SubSection title="Nearest-First Result">
            <div className="max-w-md"><FacilityResultsCard result={exampleFacilities} /></div>
          </SubSection>
          <SubSection title="Graceful Failure">
            <div className="max-w-md"><FacilityResultsCard result={{ status: "unavailable", facilities: [], message: "The live facility source is temporarily unavailable. Try again or call a local health helpline." }} /></div>
          </SubSection>
        </Section>

        <Section title="Caller Memory">
          <SubSection title="Status Variants">
            <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-card p-5">
              {memoryStates.map((status) => <MemoryStatusControl key={status} status={status} />)}
            </div>
          </SubSection>
          <SubSection title="Forget Confirmation">
            <section role="dialog" aria-modal="false" aria-labelledby="guide-forget-title" aria-describedby="guide-forget-description" className="max-w-sm rounded-xl border border-border bg-card p-5 shadow-sm">
              <h4 id="guide-forget-title" className="text-lg font-semibold text-balance">Forget What V Remembers?</h4>
              <p id="guide-forget-description" className="mt-2 break-words text-sm leading-relaxed text-muted-foreground">This deletes your saved name and care preferences. It does not end this conversation.</p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary">Keep Memory</Button>
                <Button variant="destructive">Forget Memory</Button>
              </div>
            </section>
          </SubSection>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="scroll-mt-6 border-b border-border py-9"><h2 className="text-lg font-semibold">{title}</h2><div className="mt-6 space-y-7">{children}</div></section>;
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>{children}</div>;
}

function StateCard({ title, copy, action, destructive = false }: { title: string; copy: string; action: string; destructive?: boolean }) {
  return (
    <article className={`rounded-xl border p-5 ${destructive ? "border-destructive/30 bg-destructive/10" : "border-border bg-card"}`}>
      <h4 className="text-sm font-semibold">{title}</h4>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy}</p>
      <Button className="mt-4" variant={destructive ? "destructive" : "primary"}>{action}</Button>
    </article>
  );
}
