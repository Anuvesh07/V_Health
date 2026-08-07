"use client";

import { motion, useReducedMotion } from "framer-motion";
import { HeartPulse } from "lucide-react";
import type { VoiceState } from "@/types/conversation";
import { cn } from "@/lib/utils";

const stateCopy: Record<VoiceState, string> = {
  idle: "Ready",
  connecting: "Joining Your Care Room",
  listening: "Listening",
  thinking: "Thinking Carefully",
  speaking: "Speaking",
  reconnecting: "Reconnecting",
  error: "Needs Attention",
};

const ringMotion: Record<VoiceState, { scale: number[]; opacity: number[]; duration: number }> = {
  idle: { scale: [0.96, 1.02, 0.96], opacity: [0.28, 0.52, 0.28], duration: 5 },
  connecting: { scale: [0.94, 1.04, 0.94], opacity: [0.25, 0.62, 0.25], duration: 1.8 },
  listening: { scale: [0.9, 1.1, 0.93], opacity: [0.36, 0.86, 0.4], duration: 1.35 },
  thinking: { scale: [1.04, 0.9, 1.04], opacity: [0.52, 0.24, 0.52], duration: 1.2 },
  speaking: { scale: [0.88, 1.12, 0.9], opacity: [0.45, 0.92, 0.42], duration: 0.95 },
  reconnecting: { scale: [0.94, 1.07, 0.94], opacity: [0.24, 0.7, 0.24], duration: 1.3 },
  error: { scale: [0.98, 1.01, 0.98], opacity: [0.3, 0.45, 0.3], duration: 2.5 },
};

export function VitalHalo({ state }: { state: VoiceState }) {
  const reduceMotion = useReducedMotion();
  const active = ringMotion[state];

  return (
    <div className="relative grid size-[17rem] place-items-center sm:size-[20rem]" aria-label={`Assistant status: ${stateCopy[state]}`} role="img">
      <div className="absolute inset-[5%] rounded-full bg-[var(--halo-glow)] blur-3xl" aria-hidden="true" />
      {[0, 1, 2, 3].map((ring) => (
        <motion.div
          key={ring}
          aria-hidden="true"
          className={cn(
            "absolute rounded-full border",
            state === "error" ? "border-destructive/40" : "border-primary/35",
          )}
          style={{ inset: `${ring * 9 + 2}%` }}
          animate={reduceMotion ? { opacity: 0.45 } : { scale: active.scale, opacity: active.opacity }}
          transition={{
            duration: active.duration + ring * 0.12,
            ease: "easeInOut",
            repeat: reduceMotion ? 0 : Infinity,
            delay: ring * 0.08,
          }}
        />
      ))}
      <motion.div
        className="relative grid size-28 place-items-center rounded-full border border-primary/50 bg-card/80 shadow-sm backdrop-blur-xl sm:size-32"
        animate={reduceMotion ? undefined : { scale: state === "speaking" ? [1, 1.06, 1] : [0.99, 1.02, 0.99] }}
        transition={{ duration: state === "speaking" ? 0.75 : 3.6, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="grid size-[4.25rem] place-items-center rounded-full bg-primary text-primary-foreground">
          <HeartPulse className="size-8" aria-hidden="true" />
        </div>
        <span className="absolute -bottom-10 whitespace-nowrap text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {stateCopy[state]}
        </span>
      </motion.div>
    </div>
  );
}
