import { NextRequest, NextResponse } from "next/server";
import { AgentDispatchClient, RoomServiceClient } from "livekit-server-sdk";
import { getOutboundEnv } from "@/lib/env";
import {
  OutboundCallError,
  OutboundCallService,
  verifyOperatorToken,
  type OutboundDispatchAdapter,
} from "@/lib/outbound-call";

export const runtime = "nodejs";

const WORKER_ASSIGNMENT_TIMEOUT_MS = 8_000;
const WORKER_ASSIGNMENT_POLL_MS = 250;
const LIVEKIT_JOB_RUNNING = 1;
const LIVEKIT_JOB_FAILED = 3;

async function waitForWorkerAssignment(
  client: AgentDispatchClient,
  dispatchId: string,
  roomName: string,
): Promise<void> {
  const deadline = Date.now() + WORKER_ASSIGNMENT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const dispatch = await client.getDispatch(dispatchId, roomName);
    const job = dispatch?.state?.jobs[0];
    if (job?.state?.status === LIVEKIT_JOB_FAILED) {
      throw new OutboundCallError(
        "The LiveKit agent worker rejected the outbound job. Check the Python worker terminal.",
        503,
        "unavailable",
      );
    }
    if (job?.state?.workerId || job?.state?.status === LIVEKIT_JOB_RUNNING) return;
    await new Promise((resolve) => setTimeout(resolve, WORKER_ASSIGNMENT_POLL_MS));
  }
  throw new OutboundCallError(
    "No LiveKit agent worker claimed the call. Start or reconnect `uv run python src/agent.py dev`, then retry.",
    503,
    "unavailable",
  );
}

export async function POST(request: NextRequest) {
  const parsedEnv = getOutboundEnv();
  if (!parsedEnv.success) {
    const missing = [...new Set(parsedEnv.error.issues
      .map((issue) => issue.path[0])
      .filter((key): key is string => typeof key === "string"))];
    const configurationHint = missing.length > 0
      ? ` Missing or invalid: ${missing.join(", ")}.`
      : "";
    return NextResponse.json(
      { error: `Outbound calling is not configured on the web server.${configurationHint}` },
      { status: 503 },
    );
  }
  const env = parsedEnv.data;
  const providedToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!verifyOperatorToken(providedToken, env.OUTBOUND_OPERATOR_TOKEN)) {
    return NextResponse.json({ error: "The operator access code is incorrect." }, { status: 401 });
  }

  const httpUrl = env.LIVEKIT_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  const adapter: OutboundDispatchAdapter = {
    async dispatch(command) {
      const roomClient = new RoomServiceClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
      await roomClient.createRoom({ name: command.roomName, emptyTimeout: 120, maxParticipants: 2 });
      try {
        const dispatchClient = new AgentDispatchClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
        const dispatch = await dispatchClient.createDispatch(command.roomName, env.LIVEKIT_AGENT_NAME, {
          metadata: command.metadata,
        });
        await waitForWorkerAssignment(dispatchClient, dispatch.id, command.roomName);
      } catch (cause) {
        await roomClient.deleteRoom(command.roomName).catch(() => undefined);
        throw cause;
      }
    },
  };

  try {
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      throw new OutboundCallError("The call request body must be valid JSON.", 400, "invalid");
    }
    const receipt = await new OutboundCallService(env.LIVEKIT_API_SECRET, adapter).requestCall(payload);
    return NextResponse.json(receipt, { status: 202 });
  } catch (cause) {
    if (cause instanceof OutboundCallError) {
      return NextResponse.json({ error: cause.message, code: cause.code }, { status: cause.status });
    }
    const detail = cause instanceof Error ? cause.message : "Unknown outbound call error";
    console.error("[Voice:OUTBOUND] Call dispatch failed", detail);
    return NextResponse.json(
      { error: "The call could not be started. Check the LiveKit trunk and agent worker, then try again." },
      { status: 502 },
    );
  }
}
