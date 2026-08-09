import { MediaDeviceFailure } from "livekit-client";
import type { VoiceError } from "@/types/conversation";

export type VoiceRetryAction = "none" | "microphone" | "reconnect";

export function voiceRetryAction(error: VoiceError | null): VoiceRetryAction {
  if (!error || !error.retryable) return "none";
  if (error.category === "connection" || error.category === "provider") return "reconnect";
  if (
    error.category === "permission-denied"
    || error.category === "no-device"
    || error.category === "device-busy"
  ) return "microphone";
  return "none";
}

export function connectionError(technicalDetails?: string): VoiceError {
  return {
    category: "connection",
    title: "Voice Connection Unavailable",
    message: "V could not open a private voice room. Check your connection, then try again.",
    retryable: true,
    technicalDetails,
  };
}

export function providerError(technicalDetails?: string): VoiceError {
  return {
    category: "provider",
    title: "V Needs A Moment",
    message: "The voice service did not finish that step. Try again to continue your conversation.",
    retryable: true,
    technicalDetails,
  };
}

export function messageError(technicalDetails?: string): VoiceError {
  return {
    category: "message",
    title: "Message Not Sent",
    message: "V could not send that message. Check your connection and try again.",
    retryable: false,
    technicalDetails,
  };
}

export function microphoneError(
  failure?: MediaDeviceFailure,
  technicalDetails?: string,
): VoiceError {
  switch (failure) {
    case MediaDeviceFailure.PermissionDenied:
      return {
        category: "permission-denied",
        title: "Microphone Access Is Blocked",
        message:
          "Open this site’s controls beside the address bar, allow microphone access, then choose Try Again.",
        retryable: true,
        technicalDetails,
      };
    case MediaDeviceFailure.NotFound:
      return {
        category: "no-device",
        title: "No Microphone Found",
        message: "Connect or enable a microphone, then choose Try Again.",
        retryable: true,
        technicalDetails,
      };
    case MediaDeviceFailure.DeviceInUse:
      return {
        category: "device-busy",
        title: "Microphone Is In Use",
        message: "Close the other app using your microphone, then choose Try Again.",
        retryable: true,
        technicalDetails,
      };
    default:
      return {
        category: "permission-denied",
        title: "Microphone Is Unavailable",
        message:
          "Check that this site can use your microphone in browser settings, then choose Try Again.",
        retryable: true,
        technicalDetails,
      };
  }
}

export function microphoneErrorFromCause(cause: unknown): VoiceError {
  const name = cause instanceof DOMException || cause instanceof Error ? cause.name : undefined;
  const detail = cause instanceof Error ? cause.message : String(cause || "Unknown microphone error");

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return microphoneError(MediaDeviceFailure.PermissionDenied, detail);
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return microphoneError(MediaDeviceFailure.NotFound, detail);
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return microphoneError(MediaDeviceFailure.DeviceInUse, detail);
  }
  return microphoneError(MediaDeviceFailure.Other, detail);
}
