import { gateConfigured, gateToken } from "@/infrastructure/gate";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";

import { clientKey, take, throttled } from "@/infrastructure/limits";

const GATE_COOKIE = "jobpilot_gate";
const secret = () => process.env.JOBPILOT_SESSION_SECRET || "";
const schema = z.object({ password: z.string().min(1).max(512) });

function accessValid(value: string) {
  const expected = process.env.JOBPILOT_ACCESS_PASSWORD_HASH;
  if (!expected || !gateConfigured()) return false; // fail closed when unset
  const actual = createHash("sha256").update(value).digest("hex");
  return actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请输入访问密码" }, { status: 400 });
  if (!secret() || !gateConfigured()) return Response.json({ error: "访问设置不可用，请联系运营方更新访问密码" }, { status: 503 });
  const key = clientKey(request);
  if (!take("gate:" + key, key === "shared" ? 100 : 12, 60_000)) return throttled();
  if (!accessValid(parsed.data.password)) return Response.json({ error: "访问密码不正确" }, { status: 401 });
  (await cookies()).set(GATE_COOKIE, gateToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 2592000,
    path: "/",
  });
  return Response.json({ ok: true });
}

export async function DELETE() {
  (await cookies()).delete(GATE_COOKIE);
  return Response.json({ ok: true });
}
