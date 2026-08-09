import { NextRequest, NextResponse } from "next/server";
import { AccessToken, AgentDispatchClient, RoomServiceClient } from "livekit-server-sdk";
import { getLiveKitEnv } from "@/lib/env";
import {
  CALLER_COOKIE_NAME,
  callerCookieOptions,
  resolveCallerIdentity,
  signDispatchMetadata,
} from "@/lib/caller-identity";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const parsed = getLiveKitEnv();
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "LiveKit is not configured correctly. Add the project URL, API key, and API secret from LiveKit Cloud. Put the ap2_ Murf key in agent/.env.local as MURF_API_KEY.",
        issues: parsed.error.issues.map((issue) => issue.message),
      },
      { status: 503 },
    );
  }

  const env = parsed.data;
  const roomName = `v-health-${crypto.randomUUID()}`;
  const participantName = `person-${crypto.randomUUID().slice(0, 8)}`;
  const caller = resolveCallerIdentity(request.cookies.get(CALLER_COOKIE_NAME)?.value);
  const httpUrl = env.LIVEKIT_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:");

  try {
    const roomClient = new RoomServiceClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
    await roomClient.createRoom({ name: roomName, emptyTimeout: 60, maxParticipants: 2 });

    if (env.LIVEKIT_AGENT_NAME) {
      const dispatch = new AgentDispatchClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
      await dispatch.createDispatch(roomName, env.LIVEKIT_AGENT_NAME, {
        metadata: signDispatchMetadata(caller.subjectId, env.LIVEKIT_API_SECRET),
      });
    }

    const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
      identity: participantName,
      name: "Guest",
      ttl: "15m",
    });
    token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });

    const response = NextResponse.json({
      serverUrl: env.LIVEKIT_URL,
      participantToken: await token.toJwt(),
      roomName,
    });
    if (caller.isNew) {
      response.cookies.set(
        CALLER_COOKIE_NAME,
        caller.subjectId,
        callerCookieOptions(process.env.NODE_ENV === "production"),
      );
    }
    return response;
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "Unknown LiveKit error";
    console.error("[Voice:CONNECTION] LiveKit setup failed", detail);
    return NextResponse.json(
      { error: "LiveKit could not create the private voice room. Check the server configuration and try again." },
      { status: 502 },
    );
  }
}
