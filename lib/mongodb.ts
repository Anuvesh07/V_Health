import { MongoClient } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var vHealthMongoClients: Map<string, Promise<MongoClient>> | undefined;
}

const clients = globalThis.vHealthMongoClients ?? new Map<string, Promise<MongoClient>>();
if (process.env.NODE_ENV !== "production") globalThis.vHealthMongoClients = clients;

export function getMongoClient(uri: string): Promise<MongoClient> {
  const existing = clients.get(uri);
  if (existing) return existing;
  const connection = new MongoClient(uri, {
    serverSelectionTimeoutMS: 3_000,
    connectTimeoutMS: 3_000,
  }).connect();
  clients.set(uri, connection);
  connection.catch(() => clients.delete(uri));
  return connection;
}

export function mongoConnectionMessage(
  cause: unknown,
  fallback = "Human-help requests are temporarily unavailable. Check MongoDB and retry.",
): string {
  const error = cause instanceof Error ? cause : new Error("unknown");
  const message = error.message.toLowerCase();
  if (message.includes("tls") || message.includes("ssl")) {
    return "MongoDB rejected the secure connection. In Atlas, confirm the cluster is running and add your current IP under Network Access, then restart the web server.";
  }
  if (message.includes("authentication") || message.includes("bad auth") || message.includes("code 18")) {
    return "MongoDB authentication failed. Check the database username and URL-encoded password in MONGODB_URI, then restart the web server.";
  }
  if (message.includes("querysrv") || message.includes("enotfound") || message.includes("dns")) {
    return "MongoDB DNS lookup failed. Check your internet or VPN connection and the Atlas connection string, then retry.";
  }
  if (message.includes("timed out") || message.includes("server selection")) {
    return "MongoDB could not be reached. In Atlas, confirm the cluster is running and Network Access includes your current IP, then retry.";
  }
  return fallback;
}
