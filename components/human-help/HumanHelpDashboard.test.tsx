// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HumanHelpDashboard } from "@/components/human-help/HumanHelpDashboard";

const record = {
  referenceId: "VH-A1B2C3D4",
  callerName: "Asha",
  reason: "red-flag-symptom",
  summary: "The caller reported a red-flag symptom that needs urgent local help.",
  alreadyChecked: "V applied the emergency warning-sign rule and told the caller not to wait for this chat.",
  urgency: "emergency",
  language: "hindi",
  followUpMethod: "in-app",
  status: "open",
  occurrenceCount: 1,
  revision: 1,
  createdAt: "2026-08-12T10:00:00.000Z",
  updatedAt: "2026-08-12T10:00:00.000Z",
} as const;

describe("HumanHelpDashboard", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps requests locked until the operator code succeeds", () => {
    render(<HumanHelpDashboard />);
    expect(screen.getByRole("heading", { name: "Unlock the handoff ledger" })).toBeInTheDocument();
    expect(screen.queryByText("VH-A1B2C3D4")).not.toBeInTheDocument();
  });

  it("renders the minimal consented request and not a transcript", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ requests: [record], checkedAt: "2026-08-12T10:01:00.000Z" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<HumanHelpDashboard />);
    fireEvent.change(screen.getByLabelText("Operator access code"), {
      target: { value: "3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h" },
    });
    fireEvent.click(screen.getByRole("button", { name: "View requests" }));

    await waitFor(() => expect(screen.getByText("VH-A1B2C3D4")).toBeInTheDocument());
    expect(screen.getByText("Asha")).toBeInTheDocument();
    expect(screen.getByText("emergency")).toBeInTheDocument();
    expect(screen.getByText("In this app")).toBeInTheDocument();
    expect(screen.queryByText(/full transcript/i)).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/human-help", expect.objectContaining({
      headers: { Authorization: "Bearer 3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h" },
      cache: "no-store",
    }));
  });

  it("updates status with the current revision", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ requests: [record], checkedAt: "2026-08-12T10:01:00.000Z" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ request: { ...record, status: "in-progress", revision: 2 } }),
      });
    vi.stubGlobal("fetch", fetchMock);
    render(<HumanHelpDashboard />);
    fireEvent.change(screen.getByLabelText("Operator access code"), {
      target: { value: "3Ck7qP9vN2xL8mR4sT6wY1zA5bD0fG2h" },
    });
    fireEvent.click(screen.getByRole("button", { name: "View requests" }));
    await screen.findByText("VH-A1B2C3D4");
    fireEvent.change(screen.getByLabelText("Request status"), { target: { value: "in-progress" } });

    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/human-help",
      expect.objectContaining({ method: "PATCH", body: expect.stringContaining('"revision":1') }),
    ));
  });
});
