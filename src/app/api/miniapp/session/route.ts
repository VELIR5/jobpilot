import { z } from "zod";
import { createHash } from "node:crypto";
import { one, run, transaction } from "@/infrastructure/db";
import { createBearerSession, createMiniappBindingToken, verifyMiniappBindingToken } from "@/infrastructure/auth";
import { now } from "@/infrastructure/db";

const schema = z.object({ code: z.string().min(1).max(512) });

/** Exchange wx.login code without changing the existing browser-cookie login flow. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "缺少有效的微信登录 code", code: "VALIDATION_ERROR" }, { status: 400 });
  if (!process.env.JOBPILOT_SESSION_SECRET) return Response.json({ error: "登录服务尚未配置", code: "UPSTREAM_UNAVAILABLE" }, { status: 503 });
  const appId = process.env.WECHAT_MINIAPP_APP_ID;
  const appSecret = process.env.WECHAT_MINIAPP_APP_SECRET;
  if (!appId || !appSecret) return Response.json({ error: "小程序登录尚未配置", code: "UPSTREAM_UNAVAILABLE" }, { status: 503 });
  try {
    const endpoint = new URL("https://api.weixin.qq.com/sns/jscode2session");
    endpoint.search = new URLSearchParams({ appid: appId, secret: appSecret, js_code: parsed.data.code, grant_type: "authorization_code" }).toString();
    const wx = await (await fetch(endpoint, { signal: AbortSignal.timeout(10_000), cache: "no-store" })).json() as { openid?: string; unionid?: string; errcode?: number };
    if (!wx.openid) return Response.json({ error: "微信登录校验失败", code: "UNAUTHENTICATED", retryable: false }, { status: 401 });
    const existing = one<{ userId: string }>("SELECT userId FROM miniapp_accounts WHERE openid=?", wx.openid);
    if (!existing) return Response.json({ ok: false, needsBinding: true, bindingToken: createMiniappBindingToken(wx.openid) }, { status: 200 });
    return Response.json({ ok: true, token: createBearerSession(existing.userId) });
  } catch { return Response.json({ error: "微信登录服务暂时不可用", code: "UPSTREAM_UNAVAILABLE", retryable: true }, { status: 503 }); }
}

const bindSchema = z.object({
  bindingToken: z.string().min(1).max(512),
  code: z.string().trim().toLowerCase().regex(/^[0-9a-f]{16}$/),
});

export async function PUT(request: Request) {
  const parsed = bindSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请使用网页端生成的 16 位绑定码", code: "CONFLICT" }, { status: 409 });
  const openid = verifyMiniappBindingToken(parsed.data.bindingToken);
  if (!openid) return Response.json({ error: "微信会话已过期，请重新登录", code: "UNAUTHENTICATED" }, { status: 401 });
  const hash = createHash("sha256").update(parsed.data.code).digest("hex");
  const userId = transaction(() => {
    const user = one<{ id: string; email: string }>(
      `SELECT u.id,u.email FROM user_settings s JOIN users u ON u.id=s.userId
       WHERE s.key='miniappBinding' AND s.value=? AND s.updatedAt>?`,
      hash, new Date(Date.now() - 300_000).toISOString(),
    );
    if (!user) return null;
    const timestamp = now();
    const result = run(
      `INSERT OR IGNORE INTO miniapp_accounts(openid,emailUserId,userId,createdAt,updatedAt)
       VALUES(?,?,?,?,?)`, openid, user.email, user.id, timestamp, timestamp,
    );
    if (!result.changes) return null;
    run("DELETE FROM user_settings WHERE userId=? AND key='miniappBinding'", user.id);
    return user.id;
  });
  if (!userId) return Response.json({ error: "绑定码无效、已过期或账户已绑定", code: "CONFLICT" }, { status: 409 });
  return Response.json({ ok: true, token: createBearerSession(userId) }, { headers: { "Cache-Control": "no-store" } });
}
