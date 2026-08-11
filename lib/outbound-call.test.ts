import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  OutboundCallError,
  OutboundCallService,
  verifyOperatorToken,
  type OutboundCallCommand,
} from "@/lib/outbound-call";

function request(destination: string) {
  return {
    destination,
    purpose: "triage-follow-up" as const,
    language: "english" as const,
    consentConfirmed: true as const,
    idempotencyKey: randomUUID(),
  };
}

describe("OutboundCallService", () => {
  it("validates consent and E.164 numbers before dispatch", async () => {
    const dispatch = vi.fn();
    const service = new OutboundCallService("test-signing-secret", { dispatch });

    await expect(service.requestCall({ ...request("9876543210"), consentConfirmed: false }))
      .rejects.toMatchObject({ status: 400, code: "invalid" });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("signs a short-lived dispatch and returns only a masked receipt", async () => {
    const commands: OutboundCallCommand[] = [];
    const service = new OutboundCallService("test-signing-secret", {
      dispatch: async (command) => { commands.push(command); },
    }, () => Date.parse("2026-08-11T08:00:00Z"));

    const receipt = await service.requestCall(request("+919876540001"));
    const envelope = JSON.parse(commands[0].metadata) as { payload: string; signature: string };
    const expectedSignature = createHmac("sha256", "test-signing-secret")
      .update(envelope.payload)
      .digest("base64url");
    const payload = JSON.parse(Buffer.from(envelope.payload, "base64url").toString("utf8"));

    expect(envelope.signature).toBe(expectedSignature);
    expect(payload.destination).toBe("+919876540001");
    expect(payload.destination_kind).toBe("phone");
    expect(payload.expires_at).toBe(Math.floor(Date.parse("2026-08-11T08:00:00Z") / 1000) + 300);
    expect(receipt).toMatchObject({ status: "accepted", destinationHint: "number ending 0001" });
    expect(JSON.stringify(receipt)).not.toContain("+919876540001");
  });

  it("is idempotent and rate-limits repeated phone requests", async () => {
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const service = new OutboundCallService("test-signing-secret", { dispatch });
    const firstRequest = request("+919876540002");

    const first = await service.requestCall(firstRequest);
    const repeated = await service.requestCall(firstRequest);
    expect(repeated).toEqual(first);
    expect(dispatch).toHaveBeenCalledTimes(1);

    await expect(service.requestCall(request("+919876540002")))
      .rejects.toBeInstanceOf(OutboundCallError);
  });

  it("coalesces concurrent submissions before dispatch completes", async () => {
    let completeDispatch: (() => void) | undefined;
    const dispatch = vi.fn(() => new Promise<void>((resolve) => { completeDispatch = resolve; }));
    const service = new OutboundCallService("test-signing-secret", { dispatch });
    const callRequest = request("+919876540003");

    const first = service.requestCall(callRequest);
    const second = service.requestCall(callRequest);
    expect(dispatch).toHaveBeenCalledTimes(1);
    completeDispatch?.();

    await expect(Promise.all([first, second])).resolves.toEqual([
      expect.objectContaining({ destinationHint: "number ending 0003" }),
      expect.objectContaining({ destinationHint: "number ending 0003" }),
    ]);
  });

  it("canonicalizes and signs an allowlisted Linphone SIP address", async () => {
    const commands: OutboundCallCommand[] = [];
    const service = new OutboundCallService("test-signing-secret", {
      dispatch: async (command) => { commands.push(command); },
    });

    const receipt = await service.requestCall(request("Demo.User@SIP.LINPHONE.ORG"));
    const envelope = JSON.parse(commands[0].metadata) as { payload: string };
    const payload = JSON.parse(Buffer.from(envelope.payload, "base64url").toString("utf8"));

    expect(payload.destination).toBe("sip:demo.user@sip.linphone.org");
    expect(payload.destination_kind).toBe("sip");
    expect(receipt).toMatchObject({ destinationKind: "sip" });
    expect(receipt.destinationHint).not.toContain("demo.user");
  });

  it("allows a direct SIP demo retry after 30 seconds", async () => {
    let now = Date.parse("2026-08-11T08:00:00Z");
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const service = new OutboundCallService(
      "test-signing-secret",
      { dispatch },
      () => now,
    );

    await service.requestCall(request("sip:demo@sip.linphone.org"));
    await expect(service.requestCall(request("sip:demo@sip.linphone.org")))
      .rejects.toMatchObject({ status: 429, message: expect.stringContaining("30 seconds") });

    now += 30_000;
    await expect(service.requestCall(request("sip:demo@sip.linphone.org"))).resolves.toMatchObject({
      destinationKind: "sip",
    });
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it("rejects SIP parameters, credentials, and non-Linphone domains", async () => {
    const service = new OutboundCallService("test-signing-secret", { dispatch: vi.fn() });
    await expect(service.requestCall(request("sip:user@sip.linphone.org;transport=udp")))
      .rejects.toMatchObject({ status: 400 });
    await expect(service.requestCall(request("sip:user:password@sip.linphone.org")))
      .rejects.toMatchObject({ status: 400 });
    await expect(service.requestCall(request("sip:user@127.0.0.1")))
      .rejects.toMatchObject({ status: 400 });
  });
});

describe("verifyOperatorToken", () => {
  it("compares operator access codes without accepting partial matches", () => {
    expect(verifyOperatorToken("correct-access-code", "correct-access-code")).toBe(true);
    expect(verifyOperatorToken("correct", "correct-access-code")).toBe(false);
  });
});
