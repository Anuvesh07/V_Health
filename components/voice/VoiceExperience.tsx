"use client";

import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, StartAudio } from "@livekit/components-react";
import { CareRoom } from "@/components/voice/CareRoom";
import { useLiveSession } from "@/hooks/useLiveSession";
import type { VoiceSession } from "@/types/conversation";

type ConnectionDetails = { serverUrl: string; participantToken: string; roomName: string };

export function VoiceExperience() {
  return <LiveConnector />;
}

function LiveConnector() {
  const [details, setDetails] = useState<ConnectionDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  async function connect() {
    setConnecting(true);
    setError(null);
    try {
      const response = await fetch("/api/connection-details", { method: "POST" });
      const payload = (await response.json()) as ConnectionDetails & { error?: string };
      if (!response.ok) throw new Error(payload.error || "The LiveKit room could not be created.");
      setConnecting(false);
      setDetails(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The LiveKit room could not be created.");
      setConnecting(false);
    }
  }

  if (!details) {
    const preparing = !hydrated || connecting;
    const status = error ? "error" as const : preparing ? "checking" as const : "idle" as const;
    const waiting = (detail: string) => ({ status, detail: error || detail, updatedAt: Date.now() });
    const session: VoiceSession = {
      state: preparing ? "connecting" : error ? "error" : "idle",
      messages: [],
      guidance: null,
      isMuted: false,
      isConnected: false,
      error,
      interimTranscript: "",
      diagnostics: {
        microphone: waiting(preparing ? "Preparing voice controls" : "Starts after one click"),
        stt: waiting("Waiting for LiveKit agent"),
        ai: waiting("Waiting for LiveKit agent"),
        tts: waiting("Waiting for LiveKit agent"),
        playback: waiting("Waiting for audio"),
      },
      start: connect,
      toggleMicrophone: hydrated ? connect : async () => undefined,
      toggleMute: () => undefined,
      sendText: async () => connect(),
      end: async () => undefined,
      retry: connect,
    };
    return <CareRoom session={session} />;
  }

  return (
    <LiveKitRoom
      token={details.participantToken}
      serverUrl={details.serverUrl}
      connect
      audio
      onError={(cause) => setError(`LiveKit connection failed: ${cause.message}`)}
      onMediaDeviceFailure={(failure) => setError(`Microphone failed: ${failure || "permission denied"}. Allow access and try again.`)}
      onDisconnected={() => setError("The voice connection ended. Tap Try Again to reconnect.")}
    >
      <ConnectedLiveRoom
        connectionError={error}
        clearConnectionError={() => setError(null)}
        reconnect={async () => { setDetails(null); await connect(); }}
        onEnd={() => { setError(null); setConnecting(false); setDetails(null); }}
      />
      <RoomAudioRenderer />
      <StartAudio
        label="Enable assistant audio"
        className="focus-ring fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-sm"
      />
    </LiveKitRoom>
  );
}

function ConnectedLiveRoom({ connectionError, clearConnectionError, reconnect, onEnd }: { connectionError: string | null; clearConnectionError: () => void; reconnect: () => Promise<void>; onEnd: () => void }) {
  const session = useLiveSession(onEnd, connectionError, clearConnectionError, reconnect);
  return <CareRoom session={session} />;
}
