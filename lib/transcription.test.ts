import { describe, expect, it } from "vitest";
import { isTranscriptionStreaming } from "./transcription";

describe("isTranscriptionStreaming", () => {
  it("marks an explicit non-final segment as streaming", () => {
    expect(isTranscriptionStreaming("false")).toBe(true);
  });

  it("treats final and attribute-free text streams as complete", () => {
    expect(isTranscriptionStreaming("true")).toBe(false);
    expect(isTranscriptionStreaming(undefined)).toBe(false);
  });
});
