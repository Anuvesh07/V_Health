// @vitest-environment jsdom

import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryStatusControl } from "@/components/voice/MemoryStatusControl";
import type { MemoryStatus } from "@/types/conversation";

describe("MemoryStatusControl", () => {
  afterEach(() => cleanup());

  it.each([
    ["new", "New Caller"],
    ["recognized", "Welcome Back"],
    ["consent-pending", "Waiting For Permission"],
    ["saved", "Remembered"],
    ["forgotten", "Forgotten"],
    ["unavailable", "Memory Unavailable"],
    ["checking", "Checking Memory…"],
  ] as [MemoryStatus, string][])("announces %s as %s", (status, label) => {
    render(React.createElement(MemoryStatusControl, { status }));
    expect(screen.getByRole("status")).toHaveTextContent(label);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("offers deletion only when the active session permits it", () => {
    const onForget = vi.fn();
    const { rerender } = render(React.createElement(MemoryStatusControl, {
      status: "recognized",
      canForget: true,
      onForget,
    }));
    fireEvent.click(screen.getByRole("button", { name: /Forget What V Remembers/ }));
    expect(onForget).toHaveBeenCalledOnce();
    rerender(React.createElement(MemoryStatusControl, { status: "new" }));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
