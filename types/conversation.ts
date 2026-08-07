export type VoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "reconnecting" | "error";

export type PipelineStage = "microphone" | "stt" | "ai" | "tts" | "playback";
export type PipelineStatus = "idle" | "checking" | "ready" | "active" | "success" | "error";

export type PipelineDiagnostic = {
  status: PipelineStatus;
  detail: string;
  updatedAt: number;
};

export type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  streaming?: boolean;
};

export type Urgency = "self-care" | "clinic-soon" | "urgent";

export type HealthGuidance = {
  id: string;
  title: string;
  symptoms: string[];
  possibleCauses: string[];
  homeCare: string[];
  urgency: Urgency;
  whenToVisit: string;
  nearbyCare: string;
};

export type VoiceSession = {
  state: VoiceState;
  messages: ConversationMessage[];
  guidance: HealthGuidance | null;
  isMuted: boolean;
  isConnected: boolean;
  error: string | null;
  diagnostics: Record<PipelineStage, PipelineDiagnostic>;
  interimTranscript: string;
  start: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
  toggleMute: () => void;
  sendText: (text: string) => Promise<void>;
  end: () => Promise<void>;
  retry: () => Promise<void>;
};
