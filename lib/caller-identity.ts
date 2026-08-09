import { createHmac, timingSafeEqual } from "node:crypto";

export const CALLER_COOKIE_NAME = "v_caller_device";
export const CALLER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveCallerIdentity(rawCookie: string | undefined): {
  subjectId: string;
  isNew: boolean;
} {
  if (rawCookie && UUID_V4.test(rawCookie)) {
    return { subjectId: rawCookie.toLowerCase(), isNew: false };
  }
  return { subjectId: crypto.randomUUID(), isNew: true };
}

export function signDispatchMetadata(subjectId: string, signingSecret: string): string {
  const signature = createHmac("sha256", signingSecret)
    .update(`v-memory:${subjectId}`, "utf8")
    .digest("hex");
  return JSON.stringify({ subject_id: subjectId, signature });
}

export function verifyDispatchSignature(
  subjectId: string,
  signature: string,
  signingSecret: string,
): boolean {
  const expected = createHmac("sha256", signingSecret)
    .update(`v-memory:${subjectId}`, "utf8")
    .digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function callerCookieOptions(isProduction: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProduction,
    path: "/",
    maxAge: CALLER_COOKIE_MAX_AGE,
  };
}
