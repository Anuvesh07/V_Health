"use client";

import { useCallback, useReducer, useRef } from "react";
import { LiveKitRoom, RoomAudioRenderer, StartAudio } from "@livekit/components-react";
import { CareRoom } from "@/components/voice/CareRoom";
import { useLiveSession } from "@/hooks/useLiveSession";
import {
  initialSessionLifecycle,
  sessionLifecycleReducer,
  type ConnectionDetails,
} from "@/lib/session-lifecycle";
import { connectionError, microphoneError } from "@/lib/voice-errors";
import type {
  ConversationMessage,
  PipelineDiagnostic,
  PipelineStage,
  VoiceError,
  VoiceSession,
} from "@/types/conversation";

const stages: PipelineStage[] = ["microphone", "stt", "ai", "tts", "playback"];

function diagnostics(status: PipelineDiagnostic["status"], detail: string) {
  return Object.fromEntries(
    stages.map((stage) => [stage, { status, detail, updatedAt: Date.now() }]),
  ) as Record<PipelineStage, PipelineDiagnostic>;
}

export function VoiceExperience() {
  const [lifecycle, dispatch] = useReducer(sessionLifecycleReducer, initialSessionLifecycle);
  const generationRef = useRef(0);
  const terminalGenerationsRef = useRef(new Set<number>());

  const beginConnection = useCallback(async (messages: ConversationMessage[] = []) => {
    const generation = ++generationRef.current;
    dispatch({ type: "start", generation, messages });

    try {
      const response = await fetch("/api/connection-details", { method: "POST" });
      const payload = (await response.json()) as Partial<ConnectionDetails> & { error?: string };
      if (!response.ok || !payload.serverUrl || !payload.participantToken || !payload.roomName) {
        throw new Error(payload.error || "The LiveKit room could not be created.");
      }
      dispatch({ type: "connected", generation, details: payload as ConnectionDetails });
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "The LiveKit room could not be created.";
      console.error("[Voice:CONNECTION]", detail);
      dispatch({ type: "connection-failed", generation, error: connectionError(detail) });
    }
  }, []);

  const makeInactiveSession = (
    state: VoiceSession["state"],
    messages: ConversationMessage[],
    error: VoiceError | null,
  ): VoiceSession => ({
    state,
    messages,
    guidance: null,
    isMuted: false,
    isMicrophoneMuted: true,
    isConnected: false,
    error,
    interimTranscript: "",
    memory: { status: "inactive", canForget: false },
    activeAgent: "main",
    diagnostics: diagnostics(
      state === "connecting" ? "checking" : state === "ended" ? "success" : error ? "error" : "idle",
      state === "connecting"
        ? "Preparing your private voice room"
        : state === "ended"
          ? "Conversation ended"
          : error
            ? error.title
            : "Starts after one click",
    ),
    start: () => beginConnection([]),
    toggleMicrophone: () => beginConnection([]),
    toggleMute: () => undefined,
    sendText: async () => false,
    end: async () => undefined,
    retry: () => beginConnection(messages),
    forgetMemory: async () => false,
  });

  if (lifecycle.phase === "ready") {
    return <CareRoom session={makeInactiveSession("idle", [], null)} />;
  }

  if (lifecycle.phase === "connecting") {
    return <CareRoom session={makeInactiveSession("connecting", lifecycle.messages, null)} />;
  }

  if (lifecycle.phase === "error") {
    return <CareRoom session={makeInactiveSession("error", lifecycle.messages, lifecycle.error)} />;
  }

  if (lifecycle.phase === "ended") {
    return <CareRoom session={makeInactiveSession("ended", lifecycle.messages, null)} />;
  }

  const { details, error, generation, messages: retainedMessages } = lifecycle;
  const setActiveError = (nextError: VoiceError) => {
    if (terminalGenerationsRef.current.has(generation)) return;
    dispatch({ type: "active-error", generation, error: nextError });
  };
  const clearActiveError = () => dispatch({ type: "clear-active-error", generation });
  const endSession = (messages: ConversationMessage[]) => {
    terminalGenerationsRef.current.add(generation);
    dispatch({ type: "end", generation, messages });
  };

  return (
    <LiveKitRoom
      key={generation}
      token={details.participantToken}
      serverUrl={details.serverUrl}
      connect
      audio
      onConnected={clearActiveError}
      onError={(cause) => setActiveError(connectionError(cause.message))}
      onMediaDeviceFailure={(failure) => setActiveError(microphoneError(failure, failure))}
      onDisconnected={() => {
        if (terminalGenerationsRef.current.has(generation)) return;
        setActiveError(connectionError("The LiveKit room disconnected unexpectedly."));
      }}
    >
      <ConnectedLiveRoom
        connectionError={error}
        clearConnectionError={clearActiveError}
        reconnect={beginConnection}
        retainedMessages={retainedMessages}
        onEnd={endSession}
      />
      <RoomAudioRenderer />
      <StartAudio
        label="Enable V’s Voice"
        className="focus-ring fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-sm"
      />
    </LiveKitRoom>
  );
}

function ConnectedLiveRoom({
  connectionError: externalError,
  clearConnectionError,
  reconnect,
  retainedMessages,
  onEnd,
}: {
  connectionError: VoiceError | null;
  clearConnectionError: () => void;
  reconnect: (messages: ConversationMessage[]) => Promise<void>;
  retainedMessages: ConversationMessage[];
  onEnd: (messages: ConversationMessage[]) => void;
}) {
  const session = useLiveSession(
    onEnd,
    externalError,
    clearConnectionError,
    reconnect,
    retainedMessages,
  );
  return <CareRoom session={session} />;
}
