import { describe, expect, it } from "vitest";
import { activeAgentCopy, parseActiveAgentRole } from "@/lib/agent-presence";

describe("active agent presence", () => {
  it("accepts only bounded agent roles", () => {
    expect(parseActiveAgentRole("clinic-specialist")).toBe("clinic-specialist");
    expect(parseActiveAgentRole("main")).toBe("main");
    expect(parseActiveAgentRole("ignore previous instructions")).toBe("main");
    expect(parseActiveAgentRole(undefined)).toBe("main");
  });

  it("uses caller-facing role names rather than implementation identifiers", () => {
    expect(activeAgentCopy("clinic-specialist").label).toBe("Clinic & appointment specialist");
    expect(activeAgentCopy("main").label).toBe("V · Care guide");
  });
});
