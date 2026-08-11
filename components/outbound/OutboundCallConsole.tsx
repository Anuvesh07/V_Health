"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, LoaderCircle, PhoneCall, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

const purposeOptions = [
  ["medication-reminder", "Medication reminder"],
  ["vaccination-reminder", "Vaccination reminder"],
  ["triage-follow-up", "Triage follow-up"],
] as const;

const languageOptions = [
  ["english", "English"],
  ["hindi", "हिन्दी"],
  ["hinglish", "हिंग्लिश + English"],
] as const;

type Receipt = {
  callId: string;
  status: "accepted";
  purpose: string;
  language: string;
  destinationKind: "phone" | "sip";
  destinationHint: string;
};

export function OutboundCallConsole() {
  const [destination, setDestination] = useState("");
  const [purpose, setPurpose] = useState("triage-follow-up");
  const [language, setLanguage] = useState("english");
  const [operatorToken, setOperatorToken] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const reviewButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!reviewing) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      requestAnimationFrame(() => reviewButtonRef.current?.focus());
    };
  }, [reviewing]);

  function beginReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setReceipt(null);
    setIdempotencyKey((current) => current || crypto.randomUUID());
    setReviewing(true);
  }

  function closeReview() {
    if (submitting) return;
    setReviewing(false);
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeReview();
      return;
    }
    if (event.key === "Tab") {
      const focusable = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      );
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  async function placeCall() {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/outbound-calls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${operatorToken}`,
        },
        body: JSON.stringify({
          destination,
          purpose,
          language,
          consentConfirmed,
          idempotencyKey,
        }),
      });
      const result = (await response.json()) as Receipt | { error?: string };
      if (!response.ok) {
        throw new Error("error" in result && result.error ? result.error : "The call could not be started.");
      }
      setReceipt(result as Receipt);
      setReviewing(false);
      setOperatorToken("");
      setIdempotencyKey("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The call could not be started.");
      setReviewing(false);
    } finally {
      setSubmitting(false);
    }
  }

  const selectedPurpose = purposeOptions.find(([value]) => value === purpose)?.[1] ?? purpose;
  const selectedLanguage = languageOptions.find(([value]) => value === language)?.[1] ?? language;
  const maskedDestination = maskDestination(destination);

  return (
    <>
      <section className="rounded-xl border border-border/80 bg-card/95 p-5 shadow-[0_24px_70px_-46px_oklch(0.2_0.04_180)] sm:p-7">
        <div className="mb-6 flex items-start gap-3 border-b border-border/70 pb-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <PhoneCall aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight">Authorized call</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
              Place one requested reminder or follow-up by phone number or Linphone SIP address.
            </p>
          </div>
        </div>

        <form className="grid gap-5" onSubmit={beginReview}>
          <div>
            <label className="mb-2 block text-sm font-semibold" htmlFor="call-destination">Call destination</label>
            <input
              id="call-destination"
              name="destination"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              pattern="(\+[1-9][0-9]{7,14}|(sip:)?[a-zA-Z0-9_.\-]{1,64}@sip\.linphone\.org)"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="+919876543210 or sip:username@sip.linphone.org"
              className="focus-ring h-12 w-full rounded-md border border-border bg-background px-3 text-base text-foreground placeholder:text-muted-foreground"
              aria-describedby="destination-help"
            />
            <p id="destination-help" className="mt-2 text-xs leading-5 text-muted-foreground">
              Use an E.164 number or your sip.linphone.org address. Only call an account you control.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-semibold" htmlFor="call-purpose">Reason for calling</label>
              <select
                id="call-purpose"
                name="purpose"
                value={purpose}
                onChange={(event) => setPurpose(event.target.value)}
                className="focus-ring h-12 w-full rounded-md border border-border bg-background px-3 text-base text-foreground"
              >
                {purposeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold" htmlFor="call-language">Opening language</label>
              <select
                id="call-language"
                name="language"
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                className="focus-ring h-12 w-full rounded-md border border-border bg-background px-3 text-base text-foreground"
              >
                {languageOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold" htmlFor="operator-token">Operator access code</label>
            <input
              id="operator-token"
              name="operatorToken"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              minLength={16}
              value={operatorToken}
              onChange={(event) => setOperatorToken(event.target.value)}
              className="focus-ring h-12 w-full rounded-md border border-border bg-background px-3 text-base text-foreground"
              aria-describedby="token-help"
            />
            <p id="token-help" className="mt-2 text-xs leading-5 text-muted-foreground">
              This code is sent only to the server and is cleared after an accepted request.
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-secondary/35 p-4 text-sm leading-6">
            <input
              type="checkbox"
              name="consentConfirmed"
              required
              checked={consentConfirmed}
              onChange={(event) => setConsentConfirmed(event.target.checked)}
              className="focus-ring mt-1 size-5 shrink-0 accent-[var(--primary)]"
            />
            <span>
              <span className="block font-semibold text-foreground">The person explicitly requested this call.</span>
              <span className="text-muted-foreground">I have verified the destination, purpose, and permission to contact them.</span>
            </span>
          </label>

          <Button ref={reviewButtonRef} type="submit" className="w-full sm:w-fit">
            Review call <ShieldCheck aria-hidden="true" />
          </Button>
        </form>

        <div className="mt-5 min-h-6" aria-live="polite" aria-atomic="true">
          {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : null}
          {receipt ? (
            <div className="flex items-start gap-3 rounded-lg border border-primary/35 bg-primary/8 p-4 text-sm">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <p>
                <span className="block font-semibold">Call accepted for {receipt.destinationHint}.</span>
                <span className="text-muted-foreground">The agent is joining the room and starting the phone call.</span>
              </p>
            </div>
          ) : null}
        </div>
      </section>

      {reviewing ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/55 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-title"
            aria-describedby="review-description"
            aria-busy={submitting}
            onKeyDown={handleDialogKeyDown}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="review-title" className="font-display text-2xl font-semibold">Place this call?</h2>
                <p id="review-description" className="mt-1 text-sm leading-6 text-muted-foreground">
                  Confirm the authorized recipient and reason before starting an external phone call.
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={closeReview} aria-label="Close review" disabled={submitting}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <dl className="my-5 grid gap-3 rounded-lg border border-border bg-background p-4 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Recipient</dt><dd className="font-semibold">{maskedDestination}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Purpose</dt><dd className="text-right font-semibold">{selectedPurpose}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Language</dt><dd className="font-semibold">{selectedLanguage}</dd></div>
            </dl>
            <p className="mb-5 flex gap-2 text-xs leading-5 text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              V will identify itself, explain the reason, and offer an immediate permanent opt-out.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeReview} disabled={submitting}>Go back</Button>
              <Button ref={confirmButtonRef} onClick={placeCall} disabled={submitting}>
                {submitting ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <PhoneCall aria-hidden="true" />}
                {submitting ? "Starting call…" : "Place call now"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function maskDestination(destination: string): string {
  const normalized = destination.trim().replace(/^sip:/i, "");
  if (!normalized.includes("@")) {
    return destination.length >= 4 ? `Number ending ${destination.slice(-4)}` : "Call destination";
  }
  const username = normalized.split("@", 1)[0];
  const visible = username.slice(0, 1);
  return `SIP account ${visible}${"•".repeat(Math.max(2, Math.min(6, username.length)))}@sip.linphone.org`;
}
