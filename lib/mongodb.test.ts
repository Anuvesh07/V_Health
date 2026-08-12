import { describe, expect, it } from "vitest";
import { mongoConnectionMessage } from "@/lib/mongodb";

describe("mongoConnectionMessage", () => {
  it("turns TLS failures into an actionable Atlas network hint", () => {
    expect(mongoConnectionMessage(new Error("SSL handshake failed: tlsv1 alert internal error")))
      .toContain("Network Access");
  });

  it("distinguishes authentication and DNS failures without exposing details", () => {
    expect(mongoConnectionMessage(new Error("Authentication failed code 18")))
      .toContain("URL-encoded password");
    expect(mongoConnectionMessage(new Error("querySrv ENOTFOUND")))
      .toContain("DNS lookup failed");
  });
});
