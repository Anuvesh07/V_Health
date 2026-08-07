import type { PipelineStage, PipelineStatus } from "@/types/conversation";

export function logPipeline(stage: PipelineStage, status: PipelineStatus, detail: string, data?: unknown) {
  const prefix = `[Voice:${stage.toUpperCase()}]`;
  const method = status === "error" ? console.error : status === "checking" ? console.info : console.log;
  if (data === undefined) method(prefix, status, detail);
  else method(prefix, status, detail, data);
}
