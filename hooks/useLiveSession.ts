"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat, useLocalParticipant, useRoomContext, useTranscriptions, useVoiceAssistant } from "@livekit/components-react";
import { ParticipantAgentAttributes } from "@livekit/components-core";
import type { RemoteTrackPublication } from "livekit-client";
import type { ConversationMessage, MemoryStatus, PipelineDiagnostic, PipelineStage, VoiceError, VoiceSession } from "@/types/conversation";
import { normalizeAgentState } from "@/lib/voice-state";
import { logPipeline } from "@/lib/logger";
import { isTranscriptionStreaming } from "@/lib/transcription";
import { parseFacilityLookup } from "@/lib/facility-result";
import {
  microphoneErrorFromCause,
  messageError,
  providerError,
  voiceRetryAction,
} from "@/lib/voice-errors";

const stageNames: PipelineStage[] = ["microphone", "stt", "ai", "tts", "playback"];
const memoryStatuses = new Set<MemoryStatus>([
  "checking", "new", "recognized", "consent-pending", "saved", "forgotten", "unavailable",
]);

function diagnostic(status: PipelineDiagnostic["status"], detail: string): PipelineDiagnostic {
  return { status, detail, updatedAt: Date.now() };
}

export function useLiveSession(
  onEnd: (messages: ConversationMessage[]) => void,
  externalError: VoiceError | null = null,
  clearExternalError: () => void = () => undefined,
  reconnect: (messages: ConversationMessage[]) => Promise<void> = async () => undefined,
  retainedMessages: ConversationMessage[] = [],
): VoiceSession {
  const room = useRoomContext();
  const assistant = useVoiceAssistant();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const transcriptions = useTranscriptions({ room });
  const chat = useChat();
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<VoiceError | null>(null);
  const providerErrorWasActive = useRef(false);
  const mountedRef = useRef(true);
  const forgetWaiterRef = useRef<{
    resolve: (confirmed: boolean) => void;
    timeout: ReturnType<typeof setTimeout>;
  } | null>(null);
  const state = normalizeAgentState(assistant.state);
  const providerErrorStage = assistant.agentAttributes?.["v.pipeline.error.stage"] as PipelineStage | undefined;
  const providerErrorDetail = assistant.agentAttributes?.["v.pipeline.error.detail"];
  const workerConfigVersion = assistant.agentAttributes?.["v.pipeline.config.version"];
  const configuredSttLanguage = assistant.agentAttributes?.["v.pipeline.stt.language"];
  const configuredTtsVoice = assistant.agentAttributes?.["v.pipeline.tts.voice"];
  const publishedMemoryStatus = assistant.agentAttributes?.["v.memory.status"];
  const hasSavedMemory = assistant.agentAttributes?.["v.memory.has_saved"] === "true";
  const memoryStatus: MemoryStatus = memoryStatuses.has(publishedMemoryStatus as MemoryStatus)
    ? publishedMemoryStatus as MemoryStatus
    : "checking";
  const memoryStatusRef = useRef(memoryStatus);
  memoryStatusRef.current = memoryStatus;
  const facilities = useMemo(
    () => parseFacilityLookup(assistant.agentAttributes?.["v.tool.facilities.result"]),
    [assistant.agentAttributes],
  );

  useEffect(() => {
    const waiter = forgetWaiterRef.current;
    if (!waiter || !["forgotten", "unavailable"].includes(memoryStatus)) return;
    clearTimeout(waiter.timeout);
    forgetWaiterRef.current = null;
    waiter.resolve(memoryStatus === "forgotten");
  }, [memoryStatus]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const waiter = forgetWaiterRef.current;
      if (waiter) {
        clearTimeout(waiter.timeout);
        waiter.resolve(false);
        forgetWaiterRef.current = null;
      }
    };
  }, []);

  const transcriptMessages = useMemo<ConversationMessage[]>(() => transcriptions
    .filter((stream) => stream.text.trim())
    .map((stream) => ({
      id: `transcript-${stream.streamInfo.attributes?.[ParticipantAgentAttributes.TranscriptionSegmentId] || stream.streamInfo.id}`,
      role: stream.participantInfo.identity === localParticipant.identity ? "user" as const : "assistant" as const,
      text: stream.text.trim(),
      createdAt: stream.streamInfo.timestamp || Date.now(),
      streaming: isTranscriptionStreaming(
        stream.streamInfo.attributes?.[ParticipantAgentAttributes.TranscriptionFinal],
      ),
    })), [localParticipant.identity, transcriptions]);

  const messages = useMemo<ConversationMessage[]>(() => {
    const chatMessages = chat.chatMessages.map((message) => ({
      id: `chat-${message.timestamp}-${message.from?.identity || "unknown"}`,
      role: message.from?.identity === localParticipant.identity ? ("user" as const) : ("assistant" as const),
      text: message.message,
      createdAt: message.timestamp,
    }));
    const byId = new Map(
      [...retainedMessages, ...transcriptMessages, ...chatMessages]
        .map((message) => [message.id, message] as const),
    );
    return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt);
  }, [chat.chatMessages, localParticipant.identity, retainedMessages, transcriptMessages]);

  const latestUserTranscript = [...transcriptMessages].reverse().find((message) => message.role === "user");
  const interimTranscript = latestUserTranscript?.streaming ? latestUserTranscript.text : "";

  const diagnostics = useMemo<Record<PipelineStage, PipelineDiagnostic>>(() => ({
    microphone: isMicrophoneEnabled
      ? diagnostic(state === "listening" ? "active" : "ready", state === "listening" ? "Capturing audio" : "Permission granted")
      : diagnostic("idle", "Microphone off"),
    stt: providerErrorStage === "stt"
      ? diagnostic("error", providerErrorDetail || "Speech-to-text provider failed")
      : state === "listening"
      ? diagnostic("active", interimTranscript ? "Receiving transcript" : "Waiting for speech")
      : latestUserTranscript
        ? diagnostic("success", "Latest speech transcribed")
        : diagnostic(
            assistant.agent ? "ready" : "checking",
            assistant.agent
              ? configuredSttLanguage === "multi" ? "Nova-3 multilingual ready" : "Nova-3 ready"
              : "Waiting for agent",
          ),
    ai: providerErrorStage === "ai"
      ? diagnostic("error", providerErrorDetail || "AI provider failed")
      : state === "thinking"
      ? diagnostic("active", "Generating response")
      : transcriptMessages.some((message) => message.role === "assistant")
        ? diagnostic("success", "Response received")
        : diagnostic(assistant.agent ? "ready" : "checking", assistant.agent ? "Gemma ready" : "Waiting for agent"),
    tts: providerErrorStage === "tts"
      ? diagnostic("error", providerErrorDetail || "Murf TTS failed")
      : state === "speaking"
      ? diagnostic(
          "active",
          configuredTtsVoice
            ? `Murf Falcon 2 generating speech — ${configuredTtsVoice}`
            : "Murf Falcon 2 generating speech",
        )
      : assistant.audioTrack
        ? diagnostic(
            "ready",
            configuredTtsVoice
              ? `Murf audio track connected — ${configuredTtsVoice}`
              : "Murf audio track connected",
          )
        : diagnostic(assistant.agent ? "checking" : "idle", assistant.agent ? "Waiting for first response" : "Waiting for agent"),
    playback: state === "speaking" && !isMuted
      ? diagnostic("active", "Playing assistant voice")
      : assistant.audioTrack
        ? diagnostic(isMuted ? "idle" : "ready", isMuted ? "Assistant muted" : "Speaker ready")
        : diagnostic("idle", "No audio received yet"),
  }), [assistant.agent, assistant.audioTrack, configuredSttLanguage, configuredTtsVoice, interimTranscript, isMicrophoneEnabled, isMuted, latestUserTranscript, providerErrorDetail, providerErrorStage, state, transcriptMessages]);

  useEffect(() => {
    for (const stage of stageNames) {
      const item = diagnostics[stage];
      logPipeline(stage, item.status, item.detail);
    }
  }, [diagnostics]);

  useEffect(() => {
    if (workerConfigVersion) {
      console.info(`[Voice:CONFIG] ${workerConfigVersion} STT=${configuredSttLanguage || "unknown"} TTS=${configuredTtsVoice || "unknown"}`);
    }
  }, [configuredSttLanguage, configuredTtsVoice, workerConfigVersion]);

  useEffect(() => {
    if (state === "error") setError(providerError("The voice agent reported a failed state."));
    if (state === "reconnecting") console.warn("[Voice:CONNECTION] reconnecting to LiveKit");
  }, [state]);

  useEffect(() => {
    if (providerErrorStage) {
      providerErrorWasActive.current = true;
      setError(providerError(providerErrorDetail || `${providerErrorStage.toUpperCase()} provider failed.`));
    } else if (providerErrorWasActive.current) {
      providerErrorWasActive.current = false;
      setError(null);
    }
  }, [providerErrorDetail, providerErrorStage]);

  return {
    state,
    messages,
    guidance: null,
    facilities,
    isMuted,
    isConnected: room.state === "connected",
    error: error || externalError,
    diagnostics,
    interimTranscript,
    memory: {
      status: memoryStatus,
      canForget: room.state === "connected" && (
        ["recognized", "saved"].includes(memoryStatus)
        || (memoryStatus === "consent-pending" && hasSavedMemory)
      ),
    },
    start: async () => {
      if (!isMicrophoneEnabled) await localParticipant.setMicrophoneEnabled(true);
    },
    toggleMicrophone: async () => {
      try {
        setError(null);
        clearExternalError();
        if (state === "speaking") {
          // Audio is published continuously for natural barge-in. During an
          // assistant turn, never turn an already-live microphone off.
          if (!isMicrophoneEnabled) await localParticipant.setMicrophoneEnabled(true);
          logPipeline("microphone", "active", "Speak now to interrupt the assistant");
          return;
        }
        logPipeline("microphone", "checking", isMicrophoneEnabled ? "Stopping microphone" : "Requesting browser permission");
        await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "Browser denied microphone access.";
        logPipeline("microphone", "error", detail);
        setError(microphoneErrorFromCause(cause));
      }
    },
    toggleMute: () => {
      const next = !isMuted;
      setIsMuted(next);
      (assistant.audioTrack?.publication as RemoteTrackPublication | undefined)?.setEnabled(!next);
    },
    sendText: async (text) => {
      try {
        setError(null);
        clearExternalError();
        logPipeline("ai", "checking", "Sending typed message to agent");
        await chat.send(text);
        return true;
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "Message could not be sent.";
        setError(messageError(detail));
        logPipeline("ai", "error", detail);
        return false;
      }
    },
    end: async () => {
      onEnd(messages);
      await room.disconnect();
    },
    retry: async () => {
      const activeError = error || externalError;
      const action = voiceRetryAction(activeError);
      if (action === "none") return;

      if (action === "reconnect") {
        await reconnect(messages);
        return;
      }

      try {
        await localParticipant.setMicrophoneEnabled(true);
        setError(null);
        clearExternalError();
      } catch (cause) {
        const nextError = microphoneErrorFromCause(cause);
        setError(nextError);
        logPipeline("microphone", "error", nextError.technicalDetails || nextError.message);
      }
    },
    forgetMemory: async () => {
      try {
        setError(null);
        clearExternalError();
        await chat.send("Please forget everything you remember about me.");
        const confirmed = await new Promise<boolean>((resolve) => {
          if (memoryStatusRef.current === "forgotten") {
            resolve(true);
            return;
          }
          if (memoryStatusRef.current === "unavailable") {
            resolve(false);
            return;
          }
          const timeout = setTimeout(() => {
            forgetWaiterRef.current = null;
            resolve(false);
          }, 20_000);
          forgetWaiterRef.current = { resolve, timeout };
        });
        if (!confirmed && mountedRef.current) {
          setError(messageError("V could not confirm deletion. Check the connection and try again."));
        }
        return confirmed;
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "The forget request could not be sent.";
        setError(messageError(detail));
        return false;
      }
    },
  };
}
