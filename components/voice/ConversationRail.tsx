"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, MessageCircleMore, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { HealthGuidanceCard } from "@/components/voice/HealthGuidanceCard";
import type { VoiceSession } from "@/types/conversation";

const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function ConversationRail({ session }: { session: VoiceSession }) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [session.messages, session.guidance]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "t" && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    await session.sendText(text);
  }

  return (
    <aside className="flex min-h-0 flex-col border-l border-border/70 bg-card/55 backdrop-blur-xl lg:w-[23rem]" aria-label="Conversation">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <MessageCircleMore className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Conversation</h2>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">{session.messages.length} Messages</span>
      </header>

      <div className="scrollbar-thin min-h-[18rem] flex-1 space-y-5 overflow-y-auto px-4 py-5" aria-live="polite" aria-relevant="additions text">
        <AnimatePresence initial={false}>
          {session.messages.map((message) => (
            <motion.article
              key={message.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={message.role === "user" ? "ml-8" : "mr-3"}
            >
              <div className="mb-1.5 flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {message.role === "assistant" && <Sparkles className="size-3 text-primary" aria-hidden="true" />}
                <span>{message.role === "assistant" ? "V" : "You"}</span>
                <time className="font-normal normal-case tabular-nums" dateTime={new Date(message.createdAt).toISOString()} suppressHydrationWarning>
                  {timeFormatter.format(message.createdAt)}
                </time>
              </div>
              <p className={message.role === "user" ? "rounded-lg bg-secondary px-3.5 py-3 text-sm leading-relaxed text-secondary-foreground" : "text-sm leading-7 text-card-foreground"}>
                {message.text}
                {message.streaming && <span className="ml-1 inline-block size-1.5 animate-pulse rounded-full bg-primary" aria-label="Response is streaming" />}
              </p>
            </motion.article>
          ))}
        </AnimatePresence>

        {session.state === "thinking" && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <span className="flex gap-1" aria-hidden="true">
              {[0, 1, 2].map((dot) => <span key={dot} className="size-1.5 animate-pulse rounded-full bg-primary" style={{ animationDelay: `${dot * 140}ms` }} />)}
            </span>
            Thinking Carefully…
          </div>
        )}
        {session.guidance && <HealthGuidanceCard guidance={session.guidance} />}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="safe-bottom shrink-0 border-t border-border bg-card/80 p-3">
        <label htmlFor="message" className="sr-only">Ask About Your Health</label>
        <div className="focus-within:ring-ring flex min-h-12 items-center gap-2 rounded-lg border border-border bg-background/70 p-1.5 pl-3 transition-shadow focus-within:ring-[3px]">
          <input
            ref={inputRef}
            id="message"
            name="message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask in your own words…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button size="icon" className="size-9 min-h-9" type="submit" disabled={!draft.trim() || session.state === "thinking"} aria-label="Send message">
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-2 hidden text-center text-[0.65rem] text-muted-foreground lg:block">Press <kbd className="rounded border border-border px-1 font-sans">T</kbd> to type</p>
      </form>
    </aside>
  );
}
