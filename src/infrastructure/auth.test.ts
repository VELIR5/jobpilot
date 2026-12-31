import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes, scryptSync } from "node:crypto";
import { gateConfigured, gateToken, verifyGate } from "./gate";

afterEach(() => vi.unstubAllEnvs());

describe("access gate", () => {
  it("verifies the current salted format and invalidates gate cookies after a change", async () => {
    const salt = randomBytes(16).toString("hex");
    const value = randomBytes(24).toString("hex");
    const hash = scryptSync(value, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString("hex");
    vi.stubEnv("JOBPILOT_SESSION_SECRET", randomBytes(32).toString("hex"));
    vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "scrypt-v1:" + salt + ":" + hash);
    const token = gateToken();
    expect(await verifyGate(value)).toBe(true);
    expect(await verifyGate(value + "x")).toBe(false);
    vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "scrypt-v1:" + salt + ":" + "a".repeat(64));
    expect(gateToken()).not.toBe(token);
  });
  it("rejects malformed settings without attempting a comparison", async () => {
    vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "scrypt-v1:broken");
    expect(gateConfigured()).toBe(false);
    expect(await verifyGate("wrong")).toBe(false);
    vi.stubEnv("JOBPILOT_ACCESS_PASSWORD_HASH", "b".repeat(64));
    expect(gateConfigured()).toBe(false);
    expect(await verifyGate("wrong")).toBe(false);
  });
});
