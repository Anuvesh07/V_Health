import { describe, expect, it } from "vitest";
import {
  initialSessionLifecycle,
  sessionLifecycleReducer,
  type ConnectionDetails,
} from "@/lib/session-lifecycle";

const details: ConnectionDetails = {
  serverUrl: "wss://example.livekit.cloud",
  participantToken: "token",
  roomName: "room",
};

describe("session lifecycle", () => {
  it("moves from ready to connecting to active", () => {
    const connecting = sessionLifecycleReducer(initialSessionLifecycle, { type: "start", generation: 1 });
    expect(connecting.phase).toBe("connecting");
    const active = sessionLifecycleReducer(connecting, { type: "connected", generation: 1, details });
    expect(active.phase).toBe("active");
  });

  it("makes ended terminal for its generation and preserves the transcript", () => {
    const connecting = sessionLifecycleReducer(initialSessionLifecycle, { type: "start", generation: 1 });
    const active = sessionLifecycleReducer(connecting, { type: "connected", generation: 1, details });
    const messages = [{ id: "one", role: "user" as const, text: "Hello", createdAt: 1 }];
    const ended = sessionLifecycleReducer(active, { type: "end", generation: 1, messages });

    expect(ended).toMatchObject({ phase: "ended", messages });
    const lateError = sessionLifecycleReducer(ended, {
      type: "active-error",
      generation: 1,
      error: { category: "connection", title: "Late", message: "Late", retryable: true },
    });
    expect(lateError).toEqual(ended);
  });

  it("ignores stale room events after Start Again creates a new generation", () => {
    const connecting = sessionLifecycleReducer(initialSessionLifecycle, { type: "start", generation: 2 });
    const stale = sessionLifecycleReducer(connecting, { type: "connected", generation: 1, details });
    expect(stale).toEqual(connecting);
  });

  it("retains active history across a recovery generation", () => {
    const messages = [{ id: "retained", role: "assistant" as const, text: "Still here", createdAt: 1 }];
    const connecting = sessionLifecycleReducer(initialSessionLifecycle, {
      type: "start",
      generation: 1,
      messages,
    });
    expect(connecting).toMatchObject({ phase: "connecting", messages });
    const active = sessionLifecycleReducer(connecting, { type: "connected", generation: 1, details });
    expect(active).toMatchObject({ phase: "active", messages });
  });
});
