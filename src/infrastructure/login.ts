import { randomInt, timingSafeEqual } from "node:crypto";
import { one, run, transaction } from "./db";
import { clientKey, privateDigest, take, throttled } from "./limits";

const minute = 60_000;
const keyFor = (email: string) => privateDigest("login:" + email);
const codeFor = (key: string, code: string) => privateDigest("otp:" + key + ":" + code);
export const loginReady = () => !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM_ADDRESS && process.env.JOBPILOT_SESSION_SECRET);

export async function sendLoginCode(email: string, request: Request) {
  const offline = (retry = false) => Response.json({ error: "验证码服务暂不可用，请稍后重试或联系运营方" },
    { status: 503, headers: retry ? { "Retry-After": "60" } : undefined });
  if (!loginReady()) return offline();
  const key = keyFor(email);
  const at = Date.now();
  const address = clientKey(request);
  if (!take("otp:cooldown:" + key, 1, minute) ||
      !take("otp:hour:" + key, 6, 60 * minute) ||
      !take("otp:client:" + address, address === "shared" ? 100 : 10, 10 * minute) ||
      !take("otp:global", 200, 10 * minute)) return throttled();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const hash = codeFor(key, code);
  run("DELETE FROM login_challenges WHERE expiresAt<=?", at);
  run("INSERT OR REPLACE INTO login_challenges VALUES(?,?,5,?,?)", key, hash, at, at + 10 * minute);
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_ADDRESS, to: [email], subject: "JobPilot 登录验证码",
        text: "你的登录验证码为 " + code + "，10 分钟内有效。请勿转发。如果不是你本人操作，请忽略此邮件。",
      }),
    });
    if (!result.ok) throw new Error("Email service unavailable");
    return Response.json({ ok: true, expiresIn: 600 }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    run("DELETE FROM login_challenges WHERE emailHash=? AND codeHash=?", key, hash);
    return offline(true);
  }
}

export function consumeCode(email: string, code: string) {
  const key = keyFor(email);
  return transaction(() => {
    const challenge = one<{ codeHash: string }>(
      "SELECT codeHash FROM login_challenges WHERE emailHash=? AND expiresAt>? AND remaining>0", key, Date.now(),
    );
    if (!challenge) return false;
    if (!timingSafeEqual(Buffer.from(challenge.codeHash), Buffer.from(codeFor(key, code)))) {
      run("UPDATE login_challenges SET remaining=remaining-1 WHERE emailHash=?", key);
      return false;
    }
    run("DELETE FROM login_challenges WHERE emailHash=?", key);
    return true;
  });
}
