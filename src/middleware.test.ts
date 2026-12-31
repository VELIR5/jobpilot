import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { gateToken } from "./infrastructure/gate";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

function request(path: string, options: { bearer?: string; cookies?: Record<string, string> } = {}) {
  const headers = new Headers();
  if (options.bearer) headers.set("authorization", options.bearer);
  if (options.cookies) {
    headers.set("cookie", Object.entries(options.cookies).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("; "));
  }
  return new NextRequest(`http://localhost${path}`, { headers });
}

describe("cross-client middleware", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("allows the release health check without browser cookies", () => {
    const response = proxy(request("/api/health"));
    expect(response.status).toBe(200);
  });

  it("allows the mini-program session exchange without browser cookies", () => {
    const response = proxy(request("/api/miniapp/session"));
    expect(response.status).toBe(200);
  });

  it("allows bearer API requests through to route-level signature verification", () => {
    const response = proxy(request("/api/state", { bearer: "Bearer user.signature" }));
    expect(response.status).toBe(200);
  });

  it("still rejects uncredentialed protected API requests", async () => {
    const response = proxy(request("/api/state"));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "需要访问密码" });
  });

  it("keeps the existing browser cookie path unchanged", () => {
    vi.stubEnv("JOBPILOT_SESSION_SECRET", "test-session-secret");
    vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "scrypt-v1:" + "b".repeat(32) + ":" + "a".repeat(64));
    const gate = gateToken();
    const response = proxy(request("/api/state", { cookies: { jobpilot_gate: gate, jobpilot_session: "user.sig" } }));
    expect(response.status).toBe(200);
  });

  it("rejects forged gate cookies before email sign-in", () => {
    vi.stubEnv("JOBPILOT_SESSION_SECRET", "test-session-secret");
    for (const gate of ["anything", `ok.${"0".repeat(64)}`, "非ASCII伪造标记"]) {
      expect(proxy(request("/api/invite", { cookies: { jobpilot_gate: gate } })).status).toBe(401);
    }
  });

  it("does not let a bearer header bypass the gate on sign-in endpoints", () => {
    for (const path of ["/api/invite", "/api/invite/", "/api/oauth/google/start"]) {
      expect(proxy(request(path, { bearer: "Bearer invented-token" })).status).toBe(401);
    }
  });

  it("rejects a gate signed with a previous secret", () => {
    vi.stubEnv("JOBPILOT_SESSION_SECRET", "new-secret");
    const gate = `ok.${createHmac("sha256", "old-secret").update("gate-ok").digest("hex")}`;
    expect(proxy(request("/api/invite", { cookies: { jobpilot_gate: gate } })).status).toBe(401);
  });
});
