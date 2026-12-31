import { loginJson } from "@/infrastructure/request-body";
import { z } from "zod";
import { clearSession, findOrCreateOAuthUser, setSession } from "@/infrastructure/auth";
import { consumeCode, sendLoginCode } from "@/infrastructure/login";
import { now, run } from "@/infrastructure/db";

const schema = z.object({
  email: z.string().trim().max(254).email().toLowerCase(),
  code: z.string().trim().regex(/^\d{6}$/).optional(),
  consent: z.literal(true),
});

export async function POST(request: Request) {
  const input = schema.safeParse(await loginJson(request));
  if (!input.success)
    return Response.json({ error: "请核对邮箱、验证码并同意服务条款与隐私说明" }, { status: 400 });
  const { email, code } = input.data;
  if (!code) return sendLoginCode(email, request);
  if (!process.env.JOBPILOT_SESSION_SECRET || !consumeCode(email, code))
    return Response.json({ error: "验证码无效或已过期，请重新获取" }, { status: 400 });
  const userId = findOrCreateOAuthUser(email);
  run("INSERT OR REPLACE INTO user_settings VALUES(?,?,?,?)", userId, "termsAccepted", "v1", now());
  await setSession(userId);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  await clearSession();
  return Response.json({ ok: true });
}
