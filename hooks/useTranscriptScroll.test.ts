import { describe, expect, it } from "vitest";
import {
  isTranscriptPinned,
  transcriptArrivalBehavior,
  TRANSCRIPT_PIN_THRESHOLD,
} from "@/hooks/useTranscriptScroll";

describe("transcript pinning", () => {
  it("is pinned at exactly the 72px threshold", () => {
    expect(isTranscriptPinned(1000, 428, 500)).toBe(true);
    expect(1000 - 428 - 500).toBe(TRANSCRIPT_PIN_THRESHOLD);
  });

  it("is pinned below the threshold", () => {
    expect(isTranscriptPinned(1000, 450, 500)).toBe(true);
  });

  it("respects manual history reading above the threshold", () => {
    expect(isTranscriptPinned(1000, 400, 500)).toBe(false);
  });
});

describe("transcript arrival motion", () => {
  it("uses immediate scrolling for streams, bursts, first content, and reduced motion", () => {
    for (const override of [
      { firstContent: true },
      { streaming: true },
      { rapidUpdate: true },
      { reduceMotion: true },
    ]) {
      expect(transcriptArrivalBehavior({
        firstContent: false,
        streaming: false,
        rapidUpdate: false,
        reduceMotion: false,
        ...override,
      })).toBe("auto");
    }
  });

  it("uses smooth scrolling only for an isolated finalized arrival", () => {
    expect(transcriptArrivalBehavior({
      firstContent: false,
      streaming: false,
      rapidUpdate: false,
      reduceMotion: false,
    })).toBe("smooth");
  });
});
