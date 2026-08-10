"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, MessageCircleMore, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { HealthGuidanceCard } from "@/components/voice/HealthGuidanceCard";
import { FacilityResultsCard } from "@/components/voice/FacilityResultsCard";
import { useTranscriptScroll } from "@/hooks/useTranscriptScroll";
import type { VoiceSession } from "@/types/conversation";

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function ConversationRail({ session }: { session: VoiceSession }) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const lastMessage = session.messages.at(-1);
  const contentKey = `${session.messages.length}:${lastMessage?.id || "empty"}:${lastMessage?.text.length || 0}:${session.guidance?.id || "none"}:${session.facilities?.checked_at || session.facilities?.status || "none"}`;
  const streaming = Boolean(lastMessage?.streaming);
  const {
    viewportRef,
    pinned,
    onScroll,
    onUserScrollIntent,
    followLatest,
    jumpToLatest,
  } = useTranscriptScroll({ contentKey, streaming });
  const canType = session.isConnected && !["connecting", "reconnecting", "ended", "error"].includes(session.state);
  const canSend = canType && session.state !== "thinking" && Boolean(draft.trim());

  const emptyCopy = useMemo(() => {
    if (session.state === "ended") return "No transcript was captured in this conversation.";
    if (session.isConnected) return "Your live transcript will appear here as you speak.";
    return "Your conversation will appear here after you start.";
  }, [session.isConnected, session.state]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "t" && canType && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canType]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !canSend) return;
    const sent = await session.sendText(text);
    if (!sent) return;
    setDraft("");
    followLatest();
  }

  return (
    <aside className="conversation-rail grid min-h-0 min-w-0 grid-rows-[3.5rem_minmax(0,1fr)_auto] overflow-hidden border-t border-border/70 bg-card/55 backdrop-blur-xl lg:border-l lg:border-t-0" aria-label="Conversation">
      <header className="flex min-w-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <MessageCircleMore className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="truncate text-sm font-semibold">Conversation</h2>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{session.messages.length} Messages</span>
      </header>

      <div className="relative min-h-0 min-w-0">
        <div
          ref={viewportRef}
          onScroll={onScroll}
          onWheel={onUserScrollIntent}
          onTouchStart={onUserScrollIntent}
          onKeyDown={(event) => {
            if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) {
              onUserScrollIntent();
            }
          }}
          tabIndex={0}
          aria-label="Conversation transcript"
          data-testid="transcript-scroll"
          className="scrollbar-thin absolute inset-0 min-h-0 min-w-0 space-y-5 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 py-5"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {session.messages.length === 0 ? (
            <div className="grid min-h-full place-items-center py-8 text-center">
              <div className="max-w-56">
                <span className="mx-auto grid size-10 place-items-center rounded-full border border-primary/25 bg-primary/10 text-primary">
                  <MessageCircleMore className="size-4" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold">A Quiet Place For Your Words</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{emptyCopy}</p>
              </div>
            </div>
          ) : null}

          <AnimatePresence initial={false}>
            {session.messages.map((message) => (
              <motion.article
                key={message.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={`min-w-0 max-w-full ${message.role === "user" ? "ml-8" : "mr-3"}`}
              >
                <div className="mb-1.5 flex min-w-0 items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-wide text-muted-foreground">
                  {message.role === "assistant" ? <Sparkles className="size-3 shrink-0 text-primary" aria-hidden="true" /> : null}
                  <span>{message.role === "assistant" ? "V" : "You"}</span>
                  <time className="font-normal normal-case tabular-nums" dateTime={new Date(message.createdAt).toISOString()} suppressHydrationWarning>
                    {timeFormatter.format(message.createdAt)}
                  </time>
                </div>
                <p className={`max-w-full break-words [overflow-wrap:anywhere] ${message.role === "user" ? "rounded-lg bg-secondary px-3.5 py-3 text-sm leading-relaxed text-secondary-foreground" : "text-sm leading-7 text-card-foreground"}`}>
                  {message.text}
                  {message.streaming ? <span className="ml-1 inline-block size-1.5 animate-pulse rounded-full bg-primary" aria-label="Response is streaming" /> : null}
                </p>
              </motion.article>
            ))}
          </AnimatePresence>

          {session.state === "thinking" ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <span className="flex gap-1" aria-hidden="true">
                {[0, 1, 2].map((dot) => <span key={dot} className="size-1.5 animate-pulse rounded-full bg-primary" style={{ animationDelay: `${dot * 140}ms` }} />)}
              </span>
              Thinking Carefully…
            </div>
          ) : null}
          {session.guidance ? <HealthGuidanceCard guidance={session.guidance} /> : null}
          {session.facilities ? <FacilityResultsCard result={session.facilities} /> : null}
        </div>

        {!pinned ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className="focus-ring absolute bottom-3 left-1/2 z-10 inline-flex min-h-10 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground shadow-sm transition-[background-color,transform] hover:bg-accent"
          >
            <ArrowDown className="size-3.5" aria-hidden="true" />
            Jump To Latest
            <span className="size-1.5 rounded-full bg-primary" aria-label="New conversation activity" />
          </button>
        ) : null}
      </div>

      <form onSubmit={submit} className="safe-bottom min-w-0 border-t border-border bg-card/80 p-3">
        <label htmlFor="message" className="sr-only">Ask About Your Health</label>
        <div className="focus-within:ring-ring flex min-h-12 min-w-0 items-center gap-2 rounded-lg border border-border bg-background/70 p-1.5 pl-3 transition-shadow focus-within:ring-[3px]">
          <input
            ref={inputRef}
            id="message"
            name="message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={canType ? "Ask in your own words…" : session.state === "ended" ? "Start again to send a message…" : "Start a conversation to type…"}
            autoComplete="off"
            disabled={!canType}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-70"
          />
          <Button size="icon" className="size-9 min-h-9" type="submit" disabled={!canSend} aria-label="Send message">
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-2 hidden text-center text-[0.65rem] text-muted-foreground lg:block">Press <kbd className="rounded border border-border px-1 font-sans">T</kbd> to type</p>
      </form>
    </aside>
  );
}
