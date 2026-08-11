// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OutboundCallConsole } from "@/components/outbound/OutboundCallConsole";

describe("OutboundCallConsole", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requires authorization context and reviews a masked recipient", () => {
    render(<OutboundCallConsole />);
    fireEvent.change(screen.getByLabelText("Call destination"), { target: { value: "+919876543210" } });
    fireEvent.change(screen.getByLabelText("Operator access code"), { target: { value: "operator-token-123" } });
    fireEvent.click(screen.getByText("The person explicitly requested this call."));
    fireEvent.click(screen.getByRole("button", { name: "Review call" }));

    expect(screen.getByRole("dialog", { name: "Place this call?" })).toBeInTheDocument();
    expect(screen.getByText("Number ending 3210")).toBeInTheDocument();
    expect(screen.queryByText("+919876543210")).not.toBeInTheDocument();
    expect(screen.getByText(/immediate permanent opt-out/i)).toBeInTheDocument();
  });

  it("submits an idempotent authorized request and clears the access code", async () => {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      configurable: true,
      value: () => "550e8400-e29b-41d4-a716-446655440000",
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        callId: "550e8400-e29b-41d4-a716-446655440001",
        status: "accepted",
        purpose: "triage-follow-up",
        language: "english",
        destinationKind: "phone",
        destinationHint: "number ending 3210",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<OutboundCallConsole />);

    fireEvent.change(screen.getByLabelText("Call destination"), { target: { value: "+919876543210" } });
    fireEvent.change(screen.getByLabelText("Operator access code"), { target: { value: "operator-token-123" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /explicitly requested this call/i }));
    fireEvent.click(screen.getByRole("button", { name: "Review call" }));
    fireEvent.click(screen.getByRole("button", { name: "Place call now" }));

    await waitFor(() => expect(screen.getByText(/Call accepted for number ending 3210/)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/outbound-calls", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer operator-token-123" }),
      body: expect.stringContaining("550e8400-e29b-41d4-a716-446655440000"),
    }));
    expect(screen.getByLabelText("Operator access code")).toHaveValue("");
  });

  it("accepts and masks a Linphone SIP address during review", () => {
    render(<OutboundCallConsole />);
    fireEvent.change(screen.getByLabelText("Call destination"), {
      target: { value: "sip:demo.user@sip.linphone.org" },
    });
    fireEvent.change(screen.getByLabelText("Operator access code"), {
      target: { value: "operator-token-123" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /explicitly requested this call/i }));
    fireEvent.click(screen.getByRole("button", { name: "Review call" }));

    expect(screen.getByText(/SIP account d.*@sip\.linphone\.org/)).toBeInTheDocument();
    expect(screen.queryByText("sip:demo.user@sip.linphone.org")).not.toBeInTheDocument();
  });
});
