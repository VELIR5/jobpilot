import { createHmac, createHash, scrypt, timingSafeEqual } from "node:crypto";

// Block a historical example that was published in early project notes.
const retiredHash = "0ed4c516fef5f76ac74edbf6260f7c90b6e02c0cc74e899620b21d3d9214441c";

const modern = /^scrypt-v1:([0-9a-f]{32}):([0-9a-f]{64})$/;

export function gateConfigured() {
  const hash = process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "";
  return modern.test(hash) || (/^[a-f0-9]{64}$/.test(hash) && hash !== retiredHash);
}

export async function verifyGate(value: string) {
  const stored = process.env.JOBPILOT_ACCESS_PASSWORD_HASH || "";
  if (!gateConfigured() || !value || value.length > 512) return false;
  const match = modern.exec(stored);
  if (match) {
    const key = await new Promise<Buffer>((resolve, reject) =>
      scrypt(value, match[1], 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
        (error, result) => error ? reject(error) : resolve(result)));
    return timingSafeEqual(key, Buffer.from(match[2], "hex"));
  }
  // Compatibility for private installations upgrading from 0.2.1.
  // The production preflight requires rotating this legacy format before rollout.
  return timingSafeEqual(createHash("sha256").update(value).digest(), Buffer.from(stored, "hex"));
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
