import { describe, expect, it } from "vitest";
import { normalizeAgentState, shouldEscalateToEmergency } from "@/lib/voice-state";

describe("voice state normalization", () => {
  it("hides provider-specific initialization behind the connecting state", () => {
    expect(normalizeAgentState("initializing")).toBe("connecting");
  });

  it("maps a provider failure to an actionable UI state", () => {
    expect(normalizeAgentState("failed")).toBe("error");
  });
});

describe("emergency phrase screening", () => {
  it.each(["I have chest pain", "She is unconscious", "There is heavy bleeding", "He may be having a stroke"])(
    "escalates %s",
    (message) => expect(shouldEscalateToEmergency(message)).toBe(true),
  );

  it("does not escalate a routine fever report", () => {
    expect(shouldEscalateToEmergency("I have had a mild fever since yesterday")).toBe(false);
  });
});
