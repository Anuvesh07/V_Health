import { describe, expect, it, vi } from "vitest";
import {
  CALLER_COOKIE_MAX_AGE,
  callerCookieOptions,
  resolveCallerIdentity,
  signDispatchMetadata,
  verifyDispatchSignature,
} from "@/lib/caller-identity";

describe("device-bound caller identity", () => {
  it("reuses a valid UUID cookie without exposing it as a participant identity", () => {
    const value = "550e8400-e29b-41d4-a716-446655440000";
    expect(resolveCallerIdentity(value)).toEqual({ subjectId: value, isNew: false });
  });

  it("replaces missing or malformed cookies", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "dd7af478-e4d8-41fd-bfde-94863caefdad" });
    expect(resolveCallerIdentity("not-a-private-id")).toEqual({
      subjectId: "dd7af478-e4d8-41fd-bfde-94863caefdad",
      isNew: true,
    });
    vi.unstubAllGlobals();
  });

  it("signs dispatch metadata and rejects a different subject", () => {
    const metadata = signDispatchMetadata(
      "550e8400-e29b-41d4-a716-446655440000",
      "server-secret",
    );
    const parsed = JSON.parse(metadata) as { subject_id: string; signature: string };
    expect(parsed.signature).toBe("366a59c93b045edcd04cef8a0c9e1557b32e896dbe5ca1797c08227ebc89181b");
    expect(verifyDispatchSignature(parsed.subject_id, parsed.signature, "server-secret")).toBe(true);
    expect(
      verifyDispatchSignature(
        "dd7af478-e4d8-41fd-bfde-94863caefdad",
        parsed.signature,
        "server-secret",
      ),
    ).toBe(false);
  });

  it("uses a one-year HTTP-only SameSite cookie", () => {
    expect(callerCookieOptions(true)).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      maxAge: CALLER_COOKIE_MAX_AGE,
    });
  });
});
