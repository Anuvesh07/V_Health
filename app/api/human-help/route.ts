import { NextRequest, NextResponse } from "next/server";
import { getHumanHelpEnv } from "@/lib/env";
import { toHumanHelpRecord, updateHumanHelpStatusSchema } from "@/lib/human-help";
import { getMongoClient, mongoConnectionMessage } from "@/lib/mongodb";
import { verifyOperatorToken } from "@/lib/outbound-call";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function noStoreJson(body: unknown, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

function authorize(request: NextRequest, expected: string) {
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return verifyOperatorToken(provided, expected);
}

function configurationError(issues: { path: PropertyKey[] }[]) {
  const missing = [...new Set(issues.map((issue) => issue.path[0]).filter((key): key is string => typeof key === "string"))];
  const hint = missing.length ? ` Missing or invalid: ${missing.join(", ")}.` : "";
  return noStoreJson({ error: `Human-help dashboard is not configured.${hint}` }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const parsedEnv = getHumanHelpEnv();
  if (!parsedEnv.success) return configurationError(parsedEnv.error.issues);
  if (!authorize(request, parsedEnv.data.HUMAN_HELP_OPERATOR_TOKEN)) {
    return noStoreJson({ error: "The operator access code is incorrect." }, { status: 401 });
  }
  try {
    const client = await getMongoClient(parsedEnv.data.MONGODB_URI);
    const documents = await client
      .db(parsedEnv.data.MONGODB_DATABASE)
      .collection(parsedEnv.data.MONGODB_HUMAN_HELP_COLLECTION)
      .find({}, { projection: { _id: 0 } })
      .sort({ updated_at: -1 })
      .limit(50)
      .toArray();
    const requests = documents.map(toHumanHelpRecord).filter((record) => record !== null);
    return noStoreJson({ requests, checkedAt: new Date().toISOString() });
  } catch (cause) {
    console.error("[Voice:HUMAN_HELP] Dashboard lookup failed", cause instanceof Error ? cause.name : "unknown");
    return noStoreJson(
      { error: mongoConnectionMessage(cause) },
      { status: 503 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const parsedEnv = getHumanHelpEnv();
  if (!parsedEnv.success) return configurationError(parsedEnv.error.issues);
  if (!authorize(request, parsedEnv.data.HUMAN_HELP_OPERATOR_TOKEN)) {
    return noStoreJson({ error: "The operator access code is incorrect." }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "The status update must be valid JSON." }, { status: 400 });
  }
  const parsedBody = updateHumanHelpStatusSchema.safeParse(body);
  if (!parsedBody.success) {
    return noStoreJson({ error: parsedBody.error.issues[0]?.message ?? "Invalid status update." }, { status: 400 });
  }
  try {
    const { referenceId, revision, status } = parsedBody.data;
    const now = new Date();
    const client = await getMongoClient(parsedEnv.data.MONGODB_URI);
    const result = await client
      .db(parsedEnv.data.MONGODB_DATABASE)
      .collection(parsedEnv.data.MONGODB_HUMAN_HELP_COLLECTION)
      .findOneAndUpdate(
        { reference_id: referenceId, revision },
        {
          $set: {
            status,
            updated_at: now,
            ...(status === "resolved" ? { resolved_at: now } : {}),
          },
          $inc: { revision: 1 },
          ...(status === "resolved" ? {} : { $unset: { resolved_at: "" } }),
        },
        { returnDocument: "after", projection: { _id: 0 } },
      );
    if (!result) {
      return noStoreJson(
        { error: "This request changed in another dashboard. Refresh and try again." },
        { status: 409 },
      );
    }
    const record = toHumanHelpRecord(result);
    if (!record) throw new Error("Updated human-help document failed validation.");
    return noStoreJson({ request: record });
  } catch (cause) {
    console.error("[Voice:HUMAN_HELP] Status update failed", cause instanceof Error ? cause.name : "unknown");
    return noStoreJson({ error: mongoConnectionMessage(cause) }, { status: 503 });
  }
}
