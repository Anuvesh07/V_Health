// @vitest-environment jsdom

import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CallAnalyticsDashboard } from "@/components/analytics/CallAnalyticsDashboard";

const response = {
  metrics: { totalCalls: 3, successfulCalls: 2, failedCalls: 1, successRate: 66.7 },
  recentCalls: [{
    publicId: "VC-A1B2C3D4",
    channel: "browser",
    outcome: "successful",
    successReason: "safe-guidance",
    failureType: null,
    language: "english",
    userTurnCount: 2,
    durationSeconds: 42,
    startedAt: "2026-08-13T10:00:00.000Z",
    endedAt: "2026-08-13T10:00:42.000Z",
  }],
  checkedAt: "2026-08-13T10:01:00.000Z",
};

describe("CallAnalyticsDashboard", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads immediately and shows all three required real metrics", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(React.createElement(CallAnalyticsDashboard));

    expect(await screen.findByText("Total calls")).toBeVisible();
    expect(screen.getByText("Successful calls")).toBeVisible();
    expect(screen.getByText("Failed calls")).toBeVisible();
    expect(screen.getByText("66.7%")).toBeVisible();
    expect(screen.getByText("Safe guidance delivered")).toBeVisible();
    expect(document.body).not.toHaveTextContent("transcript");
  });

  it("reloads real data when the channel filter changes", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(React.createElement(CallAnalyticsDashboard));
    await screen.findByText("Total calls");

    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "sip" } });
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining("channel=sip"),
      expect.any(Object),
    ));
  });

  it("keeps the newest filter response when requests finish out of order", async () => {
    let resolveOldRequest: (value: Response) => void = () => undefined;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(response), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        resolveOldRequest = resolve;
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ...response,
        metrics: { totalCalls: 8, successfulCalls: 6, failedCalls: 2, successRate: 75 },
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(React.createElement(CallAnalyticsDashboard));
    await screen.findByText("Total calls");

    fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "browser" } });
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "english" } });
    await screen.findByText("8");
    resolveOldRequest(new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    await waitFor(() => expect(screen.getByText("8")).toBeVisible());
  });
});
