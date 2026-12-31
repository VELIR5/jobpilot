import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { signInDestination } from "@/components/sign-in";
import { loginJson, readLimited } from "./request-body";
import { gateToken, validGateToken } from "./gate";
import { GET as health } from "@/app/api/health/route";

afterEach(() => vi.unstubAllEnvs());

it("limits streamed input by actual UTF-8 bytes, even with no declared length", async () => {
  const request = (body: string) => new Request("https://example.test", { method: "POST", body });
  expect(await readLimited(request("二"), 2)).toBeNull();
  expect((await readLimited(request("二"), 3))?.toString()).toEqual("二");
  expect(await loginJson(request(JSON.stringify({ text: "字".repeat(4000) })))).toBeNull();
  expect(await loginJson(request("not JSON"))).toBeNull();
  expect(await loginJson(request('{"consent":true}'))).toEqual({ consent: true });
});

it("only returns to known pages after sign-in", () => {
  for (const url of ["/", "/profile", "/applications/confirm", "/tracker/new?company=Acme", "/onboarding/resume"]) {
    expect(signInDestination(url)).toBe(url);
  }
  for (const url of [null, "//other.test", "/api/account?export=json", "/gate", "/%2e%2e/", "/tracker/../privacy", "/\\other.test"]) {
    expect(signInDestination(url)).toBe("/");
  }
});

it("enforces server-side expiry and signature for a gate cookie", () => {
  vi.stubEnv("JOBPILOT_SESSION_SECRET", "test-secret");
  vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "scrypt-v1:" + "a".repeat(32) + ":" + "a".repeat(64));
  const token = gateToken();
  expect(validGateToken(token)).toBe(true);
  expect(validGateToken(gateToken(Date.now() - 500))).toBe(false);
  expect(validGateToken(token.replace(/\d{13}/, "9999999999999"))).toBe(false);
});

it("checks cookie-setting requests by origin while allowing cookie-free mobile clients", () => {
  const check = (path: string, authorization: string) => proxy(new NextRequest("https://example.test/api/" + path,
    { method: "POST", headers: { origin: "https://other.test", authorization, "sec-fetch-site": "cross-site" } }));
  for (const path of ["gate", "invite", "preferences"]) expect(check(path, "Basic fixture").status).toBe(403);
  expect(check("invite", "Bearer mobile").status).toBe(403);
  expect(check("preferences", "Bearer mobile").status).toBe(200);
  expect(check("miniapp/session", "").status).toBe(200);
});

it("reports release identity against a readable database and never exposes paths", async () => {
  vi.stubEnv("JOBPILOT_RELEASE_SHA", "a".repeat(40));
  expect(await (await health()).json()).toEqual({ status: "ok", releaseSha: "a".repeat(40), releasedAt: null });
});
