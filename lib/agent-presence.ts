export const activeAgentRoles = ["main", "clinic-specialist"] as const;

export type ActiveAgentRole = (typeof activeAgentRoles)[number];

const roleSet = new Set<string>(activeAgentRoles);

export function parseActiveAgentRole(value: unknown): ActiveAgentRole {
  return typeof value === "string" && roleSet.has(value)
    ? value as ActiveAgentRole
    : "main";
}

export function activeAgentCopy(role: ActiveAgentRole) {
  if (role === "clinic-specialist") {
    return {
      label: "Clinic & appointment specialist",
      heading: "Let’s plan your next care visit.",
      description: "Your request and recent conversation came with you.",
    };
  }
  return {
    label: "V · Care guide",
    heading: "Hello. How are you feeling today?",
    description: "Speak freely. V will listen, explain simply, and help you decide what to do next.",
  };
}
