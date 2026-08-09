import type { ConversationMessage, VoiceError } from "@/types/conversation";

export type ConnectionDetails = {
  serverUrl: string;
  participantToken: string;
  roomName: string;
};

export type SessionLifecycle =
  | { phase: "ready"; generation: number }
  | { phase: "connecting"; generation: number; messages: ConversationMessage[] }
  | { phase: "active"; generation: number; details: ConnectionDetails; error: VoiceError | null; messages: ConversationMessage[] }
  | { phase: "ended"; generation: number; messages: ConversationMessage[] }
  | { phase: "error"; generation: number; error: VoiceError; messages: ConversationMessage[] };

export type SessionLifecycleAction =
  | { type: "start"; generation: number; messages?: ConversationMessage[] }
  | { type: "connected"; generation: number; details: ConnectionDetails }
  | { type: "connection-failed"; generation: number; error: VoiceError }
  | { type: "active-error"; generation: number; error: VoiceError }
  | { type: "clear-active-error"; generation: number }
  | { type: "end"; generation: number; messages: ConversationMessage[] };

export const initialSessionLifecycle: SessionLifecycle = { phase: "ready", generation: 0 };

export function sessionLifecycleReducer(
  state: SessionLifecycle,
  action: SessionLifecycleAction,
): SessionLifecycle {
  if (action.type === "start") {
    if (action.generation <= state.generation) return state;
    return { phase: "connecting", generation: action.generation, messages: [...(action.messages || [])] };
  }

  if (action.generation !== state.generation) return state;

  switch (action.type) {
    case "connected":
      return state.phase === "connecting"
        ? { phase: "active", generation: state.generation, details: action.details, error: null, messages: state.messages }
        : state;
    case "connection-failed":
      return state.phase === "connecting"
        ? { phase: "error", generation: state.generation, error: action.error, messages: state.messages }
        : state;
    case "active-error":
      return state.phase === "active" ? { ...state, error: action.error } : state;
    case "clear-active-error":
      return state.phase === "active" ? { ...state, error: null } : state;
    case "end":
      return state.phase === "active"
        ? { phase: "ended", generation: state.generation, messages: [...action.messages] }
        : state;
  }
}
