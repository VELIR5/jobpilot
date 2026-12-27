import { createHmac } from "node:crypto";
import { one, run } from "./db";

export function privateDigest(value: string) {
  const secret = process.env.JOBPILOT_SESSION_SECRET;
  if (!secret) throw new Error("Missing session configuration");
  return createHmac("sha256", secret).update(value).digest("hex");
}

// Only trust an ingress that overwrites this header. Without it the global budget still applies.
export function clientKey(request: Request) {
  const header = process.env.JOBPILOT_TRUSTED_IP_HEADER;
  return header && /^[a-zA-Z0-9-]+$/.test(header) ? request.headers.get(header)?.slice(0, 100) || "unknown" : "shared";
}

export function take(key: string, max: number, durationMs: number) {
  const at = Date.now();
  const bucket = privateDigest("limit:" + key);
  run("DELETE FROM request_limits WHERE expiresAt<=?", at);
  const result = one<{ hits: number }>(
    `INSERT INTO request_limits VALUES(?,1,?)
     ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?
     RETURNING hits`, bucket, at + durationMs, max,
  );
  return !!result;
}

export function throttled(seconds = 60) {
  return Response.json({ error: "操作频繁，请稍后再试", code: "RATE_LIMITED" },
    { status: 429, headers: { "Retry-After": String(seconds) } });
}
