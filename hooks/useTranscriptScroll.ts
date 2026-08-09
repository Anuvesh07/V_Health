"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const TRANSCRIPT_PIN_THRESHOLD = 72;

export function isTranscriptPinned(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
) {
  return scrollHeight - scrollTop - clientHeight <= TRANSCRIPT_PIN_THRESHOLD;
}

export function transcriptArrivalBehavior({
  firstContent,
  streaming,
  rapidUpdate,
  reduceMotion,
}: {
  firstContent: boolean;
  streaming: boolean;
  rapidUpdate: boolean;
  reduceMotion: boolean;
}): ScrollBehavior {
  return firstContent || streaming || rapidUpdate || reduceMotion ? "auto" : "smooth";
}

type TranscriptScrollOptions = {
  contentKey: string;
  streaming: boolean;
};

export function useTranscriptScroll({ contentKey, streaming }: TranscriptScrollOptions) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const firstContentRef = useRef(true);
  const lastUpdateAtRef = useRef(0);
  const ignoreScrollUntilRef = useRef(0);
  const [pinned, setPinned] = useState(true);

  const updatePinned = useCallback((next: boolean) => {
    pinnedRef.current = next;
    setPinned((current) => current === next ? current : next);
  }, []);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "auto") => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    updatePinned(true);
    ignoreScrollUntilRef.current = performance.now() + (behavior === "smooth" ? 500 : 50);
    viewport.scrollTo({ top: viewport.scrollHeight, behavior });
  }, [updatePinned]);

  const onScroll = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || performance.now() < ignoreScrollUntilRef.current) return;
    updatePinned(isTranscriptPinned(viewport.scrollHeight, viewport.scrollTop, viewport.clientHeight));
  }, [updatePinned]);

  const onUserScrollIntent = useCallback(() => {
    ignoreScrollUntilRef.current = 0;
  }, []);

  const followLatest = useCallback(() => scrollToLatest("auto"), [scrollToLatest]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !pinnedRef.current) return;

    const now = performance.now();
    const rapidUpdate = now - lastUpdateAtRef.current < 450;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = transcriptArrivalBehavior({
      firstContent: firstContentRef.current,
      streaming,
      rapidUpdate,
      reduceMotion,
    });
    firstContentRef.current = false;
    lastUpdateAtRef.current = now;

    const frame = window.requestAnimationFrame(() => scrollToLatest(behavior));
    return () => window.cancelAnimationFrame(frame);
  }, [contentKey, scrollToLatest, streaming]);

  const jumpToLatest = useCallback(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollToLatest(reduceMotion ? "auto" : "smooth");
  }, [scrollToLatest]);

  return {
    viewportRef,
    pinned,
    onScroll,
    onUserScrollIntent,
    followLatest,
    jumpToLatest,
  };
}
