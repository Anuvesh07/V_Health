import { NextRequest, NextResponse } from "next/server";
import {
  analyticsMatch,
  analyticsQuerySchema,
  toCallAnalyticsRecord,
} from "@/lib/call-analytics";
import { getCallAnalyticsEnv } from "@/lib/env";
import { getMongoClient, mongoConnectionMessage } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function noStoreJson(body: unknown, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

function configurationError(issues: { path: PropertyKey[] }[]) {
  const invalid = [...new Set(
    issues.map((issue) => issue.path[0]).filter((key): key is string => typeof key === "string"),
  )];
  const hint = invalid.length ? ` Missing or invalid: ${invalid.join(", ")}.` : "";
  return noStoreJson({ error: `Call analytics is not configured.${hint}` }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const parsedEnv = getCallAnalyticsEnv();
  if (!parsedEnv.success) return configurationError(parsedEnv.error.issues);

  const parsedQuery = analyticsQuerySchema.safeParse({
    days: request.nextUrl.searchParams.get("days") ?? "30",
    channel: request.nextUrl.searchParams.get("channel") ?? "all",
    language: request.nextUrl.searchParams.get("language") ?? "all",
  });
  if (!parsedQuery.success) {
    return noStoreJson({ error: "One or more analytics filters are invalid." }, { status: 400 });
  }

  try {
    const client = await getMongoClient(parsedEnv.data.MONGODB_URI);
    const [result] = await client
      .db(parsedEnv.data.MONGODB_DATABASE)
      .collection(parsedEnv.data.MONGODB_CALL_ANALYTICS_COLLECTION)
      .aggregate([
        {
          $match: {
            ...analyticsMatch(parsedQuery.data),
            outcome: { $in: ["successful", "failed"] },
          },
        },
        {
          $facet: {
            metrics: [{
              $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                successfulCalls: {
                  $sum: { $cond: [{ $eq: ["$outcome", "successful"] }, 1, 0] },
                },
                failedCalls: {
                  $sum: { $cond: [{ $eq: ["$outcome", "failed"] }, 1, 0] },
                },
              },
            }],
            recentCalls: [
              { $sort: { ended_at: -1 } },
              { $limit: 25 },
              {
                $project: {
                  _id: 0,
                  public_id: 1,
                  channel: 1,
                  outcome: 1,
                  success_reason: 1,
                  failure_type: 1,
                  language: 1,
                  user_turn_count: 1,
                  duration_seconds: 1,
                  started_at: 1,
                  ended_at: 1,
                },
              },
            ],
          },
        },
      ])
      .toArray();

    const rawMetrics = result?.metrics?.[0];
    const totalCalls = Number(rawMetrics?.totalCalls ?? 0);
    const successfulCalls = Number(rawMetrics?.successfulCalls ?? 0);
    const failedCalls = Number(rawMetrics?.failedCalls ?? 0);
    const recentCalls = Array.isArray(result?.recentCalls)
      ? result.recentCalls
        .map((document: Record<string, unknown>) => toCallAnalyticsRecord(document))
        .filter((record): record is NonNullable<typeof record> => record !== null)
      : [];

    return noStoreJson({
      metrics: {
        totalCalls,
        successfulCalls,
        failedCalls,
        successRate: totalCalls ? Math.round((successfulCalls / totalCalls) * 1_000) / 10 : 0,
      },
      recentCalls,
      checkedAt: new Date().toISOString(),
    });
  } catch (cause) {
    console.error("[Voice:ANALYTICS] Dashboard lookup failed", cause instanceof Error ? cause.name : "unknown");
    return noStoreJson(
      {
        error: mongoConnectionMessage(
          cause,
          "Call analytics are temporarily unavailable. Check MongoDB and retry.",
        ),
      },
      { status: 503 },
    );
  }
}
