import type { VoiceState } from "@/types/conversation";

const emergencyPattern = /\b(chest pain|breath(?:ing)? difficulty|unconscious|heavy bleeding|stroke|seizure)\b/i;

export function shouldEscalateToEmergency(text: string) {
  return emergencyPattern.test(text);
}

export function normalizeAgentState(state: string): VoiceState {
  switch (state) {
    case "listening":
      return "listening";
    case "thinking":
      return "thinking";
    case "speaking":
      return "speaking";
    case "connecting":
    case "initializing":
      return "connecting";
    case "disconnected":
      return "reconnecting";
    case "failed":
      return "error";
    default:
      return "idle";
  }
}
