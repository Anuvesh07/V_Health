import { describe, expect, it } from "vitest";
import { MediaDeviceFailure } from "livekit-client";
import {
  connectionError,
  messageError,
  microphoneError,
  microphoneErrorFromCause,
  providerError,
  voiceRetryAction,
} from "@/lib/voice-errors";

describe("microphone errors", () => {
  it.each([
    [MediaDeviceFailure.PermissionDenied, "permission-denied", "site’s controls"],
    [MediaDeviceFailure.NotFound, "no-device", "Connect or enable"],
    [MediaDeviceFailure.DeviceInUse, "device-busy", "other app"],
  ])("maps %s to an actionable category", (failure, category, copy) => {
    const error = microphoneError(failure);
    expect(error.category).toBe(category);
    expect(error.message).toContain(copy);
    expect(error.retryable).toBe(true);
  });
});

describe("voice error categories", () => {
  it.each([
    [connectionError("socket closed"), "connection", true],
    [providerError("tts failed"), "provider", true],
    [messageError("data channel closed"), "message", false],
  ] as const)("creates a stable %s error", (error, category, retryable) => {
    expect(error.category).toBe(category);
    expect(error.retryable).toBe(retryable);
    expect(error.message).not.toContain(error.technicalDetails || "__missing__");
  });

  it.each([
    ["NotAllowedError", "permission-denied"],
    ["NotFoundError", "no-device"],
    ["NotReadableError", "device-busy"],
  ] as const)("maps browser %s failures", (name, category) => {
    expect(microphoneErrorFromCause(new DOMException("raw browser detail", name)).category).toBe(category);
  });

  it.each([
    [connectionError(), "reconnect"],
    [providerError(), "reconnect"],
    [microphoneError(MediaDeviceFailure.PermissionDenied), "microphone"],
    [microphoneError(MediaDeviceFailure.NotFound), "microphone"],
    [microphoneError(MediaDeviceFailure.DeviceInUse), "microphone"],
    [messageError(), "none"],
    [null, "none"],
  ] as const)("chooses the appropriate recovery operation", (error, action) => {
    expect(voiceRetryAction(error)).toBe(action);
  });
});
