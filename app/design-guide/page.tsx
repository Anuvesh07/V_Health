import Link from "next/link";
import { ArrowLeft, Mic, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { VitalHalo } from "@/components/voice/VitalHalo";
import { HealthGuidanceCard } from "@/components/voice/HealthGuidanceCard";
import type { HealthGuidance, VoiceState } from "@/types/conversation";

const haloStates: VoiceState[] = ["idle", "listening", "thinking", "speaking"];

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
              {haloStates.map((state) => <div key={state} className="grid min-h-72 place-items-center border-b border-border p-2 sm:odd:border-r xl:border-b-0"><div className="scale-[0.68]"><VitalHalo state={state} /></div></div>)}
            </div>
          </SubSection>
        </Section>

        <Section title="Health Guidance">
          <SubSection title="Clinic-Soon Composition">
            <div className="max-w-md"><HealthGuidanceCard guidance={exampleGuidance} /></div>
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
