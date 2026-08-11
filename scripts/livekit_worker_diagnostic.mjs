import crypto from "node:crypto";
import fs from "node:fs";
import { AgentDispatchClient, RoomServiceClient } from "livekit-server-sdk";

const values = {};
for (const raw of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#") || !line.includes("=")) continue;
  const separator = line.indexOf("=");
  values[line.slice(0, separator).trim()] = line
    .slice(separator + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
}

const required = ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"];
const missing = required.filter((name) => !values[name]);
if (missing.length) throw new Error(`Missing ${missing.join(", ")} in .env.local`);

const host = values.LIVEKIT_URL.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
const roomName = `v-health-diagnostic-${crypto.randomUUID()}`;
const roomClient = new RoomServiceClient(host, values.LIVEKIT_API_KEY, values.LIVEKIT_API_SECRET);
const dispatchClient = new AgentDispatchClient(host, values.LIVEKIT_API_KEY, values.LIVEKIT_API_SECRET);

await roomClient.createRoom({ name: roomName, emptyTimeout: 30, maxParticipants: 1 });
try {
  // Invalid metadata makes a healthy worker reject this job before any SIP call.
  const created = await dispatchClient.createDispatch(
    roomName,
    values.LIVEKIT_AGENT_NAME || "v-health",
    { metadata: "{}" },
  );
  console.log(`dispatch_created=${Boolean(created.id)}`);
  let resolved = false;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const current = await dispatchClient.getDispatch(created.id, roomName);
    const job = current?.state?.jobs?.[0];
    if (job?.state?.workerId || job?.state?.status === 1 || job?.state?.status === 3) {
      console.log(
        `job_status=${job.state.status} worker_claimed=${Boolean(job.state.workerId)} `
        + `error_present=${Boolean(job.state.error)}`,
      );
      resolved = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!resolved) console.log("job_status=pending worker_claimed=false");
} finally {
  await roomClient.deleteRoom(roomName).catch(() => undefined);
}
