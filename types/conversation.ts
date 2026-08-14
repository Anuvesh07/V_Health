export type VoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "reconnecting" | "ended" | "error";

export type VoiceErrorCategory =
  | "permission-denied"
  | "no-device"
  | "device-busy"
  | "connection"
  | "provider"
  | "message";

export type VoiceError = {
  category: VoiceErrorCategory;
  title: string;
  message: string;
  retryable: boolean;
  technicalDetails?: string;
};

export type MemoryStatus =
  | "inactive"
  | "checking"
  | "new"
  | "recognized"
  | "consent-pending"
  | "saved"
  | "forgotten"
  | "unavailable";

export type VoiceMemory = {
  status: MemoryStatus;
  canForget: boolean;
};

export type ActiveAgentRole = "main" | "clinic-specialist";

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

export type HealthFacility = {
  name: string;
  kind: string;
  address: string;
  distance_km: number;
  latitude: number;
  longitude: number;
  last_updated_at: string | null;
};

export type FacilityLookup = {
  status: "available" | "none-found" | "unavailable";
  query_location?: string;
  resolved_location?: string;
  checked_at?: string;
  source?: string;
  facilities: HealthFacility[];
  message?: string;
};

export type VoiceSession = {
  state: VoiceState;
  messages: ConversationMessage[];
  guidance: HealthGuidance | null;
  facilities?: FacilityLookup | null;
  isMuted: boolean;
  isMicrophoneMuted: boolean;
  isConnected: boolean;
  error: VoiceError | null;
  diagnostics: Record<PipelineStage, PipelineDiagnostic>;
  interimTranscript: string;
  memory: VoiceMemory;
  activeAgent: ActiveAgentRole;
  start: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
  toggleMute: () => void;
  sendText: (text: string) => Promise<boolean>;
  end: () => Promise<void>;
  retry: () => Promise<void>;
  forgetMemory: () => Promise<boolean>;
};
