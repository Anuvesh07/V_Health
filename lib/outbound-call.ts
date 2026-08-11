import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const outboundPurposes = [
  "medication-reminder",
  "vaccination-reminder",
  "triage-follow-up",
] as const;
export const outboundLanguages = ["english", "hindi", "hinglish"] as const;

const e164Pattern = /^\+[1-9]\d{7,14}$/;
const linphoneSipPattern = /^(?:sip:)?([a-z0-9_.-]{1,64})@sip\.linphone\.org$/i;

const outboundDestinationSchema = z.string().trim().transform((value, context) => {
  if (e164Pattern.test(value)) return value;
  const sipMatch = linphoneSipPattern.exec(value);
  if (sipMatch) return `sip:${sipMatch[1].toLowerCase()}@sip.linphone.org`;
  context.addIssue({
    code: "custom",
    message: "Use an E.164 number or a Linphone address such as sip:username@sip.linphone.org.",
  });
  return z.NEVER;
});

export const outboundCallRequestSchema = z.object({
  destination: outboundDestinationSchema,
  purpose: z.enum(outboundPurposes),
  language: z.enum(outboundLanguages),
  consentConfirmed: z.literal(true, { error: "Confirm that this person requested the call." }),
  idempotencyKey: z.string().uuid(),
});

export type OutboundCallRequest = z.infer<typeof outboundCallRequestSchema>;
export type OutboundCallCommand = OutboundCallRequest & {
  callId: string;
  roomName: string;
  metadata: string;
};

export type OutboundCallReceipt = {
  callId: string;
  status: "accepted";
  purpose: OutboundCallRequest["purpose"];
  language: OutboundCallRequest["language"];
  destinationKind: "phone" | "sip";
  destinationHint: string;
};

export interface OutboundDispatchAdapter {
  dispatch(command: OutboundCallCommand): Promise<void>;
}

export class OutboundCallError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: "invalid" | "unauthorized" | "duplicate" | "unavailable",
  ) {
    super(message);
  }
}

type AcceptedRequest = {
  fingerprint: string;
  receipt: OutboundCallReceipt;
  acceptedAt: number;
};

type PendingRequest = {
  fingerprint: string;
  receipt: Promise<OutboundCallReceipt>;
};

const acceptedRequests = new Map<string, AcceptedRequest>();
const pendingRequests = new Map<string, PendingRequest>();
const recentDestinations = new Map<string, number>();
const IDEMPOTENCY_TTL_MS = 15 * 60_000;
const PHONE_DESTINATION_COOLDOWN_MS = 5 * 60_000;
// Direct SIP is primarily a local demo path. A short guard still prevents
// accidental double-clicks without hiding a downstream SIP failure for five minutes.
const SIP_DESTINATION_COOLDOWN_MS = 30_000;

export class OutboundCallService {
  constructor(
    private readonly signingSecret: string,
    private readonly adapter: OutboundDispatchAdapter,
    private readonly now: () => number = Date.now,
  ) {}

  async requestCall(raw: unknown): Promise<OutboundCallReceipt> {
    const parsed = outboundCallRequestSchema.safeParse(raw);
    if (!parsed.success) {
      throw new OutboundCallError(parsed.error.issues[0]?.message || "Call request is invalid.", 400, "invalid");
    }
    const request = parsed.data;
    const now = this.now();
    this.purgeExpired(now);
    const requestFingerprint = createHash("sha256")
      .update(`${request.destination}|${request.purpose}|${request.language}`)
      .digest("hex");
    const existing = acceptedRequests.get(request.idempotencyKey);
    if (existing) {
      if (existing.fingerprint !== requestFingerprint) {
        throw new OutboundCallError("That request key was already used for a different call.", 409, "duplicate");
      }
      return existing.receipt;
    }
    const pending = pendingRequests.get(request.idempotencyKey);
    if (pending) {
      if (pending.fingerprint !== requestFingerprint) {
        throw new OutboundCallError("That request key is already being used for a different call.", 409, "duplicate");
      }
      return pending.receipt;
    }

    const destinationFingerprint = createHmac("sha256", this.signingSecret)
      .update(request.destination)
      .digest("hex");
    const cooldownExpiresAt = recentDestinations.get(destinationFingerprint);
    if (cooldownExpiresAt !== undefined && now < cooldownExpiresAt) {
      const retryAfterSeconds = Math.max(1, Math.ceil((cooldownExpiresAt - now) / 1_000));
      throw new OutboundCallError(
        `A call to this destination was requested recently. Try again in ${retryAfterSeconds} seconds.`,
        429,
        "duplicate",
      );
    }

    const callId = randomUUID();
    const roomName = `v-health-outbound-${callId}`;
    const metadata = signOutboundMetadata(
      {
        call_id: callId,
        destination: request.destination,
        destination_kind: destinationKind(request.destination),
        purpose: request.purpose,
        language: request.language,
        attempt: 1,
        authorized_at: new Date(now).toISOString(),
        expires_at: Math.floor(now / 1000) + 5 * 60,
      },
      this.signingSecret,
    );
    const receipt: OutboundCallReceipt = {
      callId,
      status: "accepted",
      purpose: request.purpose,
      language: request.language,
      destinationKind: destinationKind(request.destination),
      destinationHint: maskDestination(request.destination),
    };

    // Reserve both keys before awaiting the network. JavaScript can otherwise
    // interleave two identical submissions while the first dispatch is pending.
    const destinationCooldown = request.destination.startsWith("sip:")
      ? SIP_DESTINATION_COOLDOWN_MS
      : PHONE_DESTINATION_COOLDOWN_MS;
    const cooldownExpiresAtForRequest = now + destinationCooldown;
    recentDestinations.set(destinationFingerprint, cooldownExpiresAtForRequest);
    const dispatchReceipt = this.adapter
      .dispatch({ ...request, callId, roomName, metadata })
      .then(() => {
        acceptedRequests.set(request.idempotencyKey, {
          fingerprint: requestFingerprint,
          receipt,
          acceptedAt: now,
        });
        return receipt;
      })
      .catch((cause: unknown) => {
        if (recentDestinations.get(destinationFingerprint) === cooldownExpiresAtForRequest) {
          recentDestinations.delete(destinationFingerprint);
        }
        throw cause;
      })
      .finally(() => pendingRequests.delete(request.idempotencyKey));
    pendingRequests.set(request.idempotencyKey, {
      fingerprint: requestFingerprint,
      receipt: dispatchReceipt,
    });
    return dispatchReceipt;
  }

  private purgeExpired(now: number) {
    for (const [key, value] of acceptedRequests) {
      if (now - value.acceptedAt >= IDEMPOTENCY_TTL_MS) acceptedRequests.delete(key);
    }
    for (const [key, expiresAt] of recentDestinations) {
      if (now >= expiresAt) recentDestinations.delete(key);
    }
  }
}

function destinationKind(destination: string): "phone" | "sip" {
  return destination.startsWith("sip:") ? "sip" : "phone";
}

function maskDestination(destination: string): string {
  if (!destination.startsWith("sip:")) return `number ending ${destination.slice(-4)}`;
  const username = destination.slice(4).split("@", 1)[0];
  const visible = username.slice(0, 1);
  return `SIP account ${visible}${"•".repeat(Math.max(2, Math.min(6, username.length)))}@sip.linphone.org`;
}

export function verifyOperatorToken(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

function signOutboundMetadata(payload: Record<string, unknown>, secret: string): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
  return JSON.stringify({ kind: "v-health-outbound-v1", payload: encodedPayload, signature });
}
