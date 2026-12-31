import { createHmac, scrypt, timingSafeEqual } from "node:crypto";

import { gateFormat, gateOptions } from "./gate-format.mjs";

export function gateConfigured() {
  return gateFormat.test(process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "");
}

export async function verifyGate(value: string) {
  const match = gateFormat.exec(process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "");
  if (!match || !value || value.length > 512) return false;
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(value, match[1], 32, gateOptions, (error, result) => error ? reject(error) : resolve(result)));
  return timingSafeEqual(key, Buffer.from(match[2], "hex"));
}

export const GATE_LIFETIME = 30 * 86400;

export function gateToken(expires = Date.now() + GATE_LIFETIME * 1000) {
  const hash = process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "";
  const payload = "v3." + expires;
  return payload + "." + createHmac("sha256", process.env.JOBPILOT_SESSION_SECRET || "")
    .update("gate:" + payload + ":" + hash).digest("hex");
}

export function validGateToken(token: string) {
  if (!process.env.JOBPILOT_SESSION_SECRET || !gateConfigured()) return false;
  const match = /^v3\.(\d{13})\.[a-f0-9]{64}$/.exec(token);
  if (!match || Number(match[1]) <= Date.now()) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(gateToken(Number(match[1]))));
}
