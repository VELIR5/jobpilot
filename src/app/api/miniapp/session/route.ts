import { clientKey, take, throttled } from "@/infrastructure/limits";
import { loginJson } from "@/infrastructure/request-body";
import { z } from "zod";
import { createHash } from "node:crypto";
import { now, one, run, transaction } from "@/infrastructure/db";
import { createBearerSession, createMiniappBindingToken, verifyMiniappBindingToken } from "@/infrastructure/auth";

const schema = z.object({ code: z.string().min(1).max(512) });

/** Exchange wx.login code without changing the existing browser-cookie login flow. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await loginJson(request));
  if (!parsed.success) return Response.json({ error: "缺少有效的微信登录 code", code: "VALIDATION_ERROR" }, { status: 400 });
  if (!process.env.JOBPILOT_SESSION_SECRET) return Response.json({ error: "登录服务尚未配置", code: "UPSTREAM_UNAVAILABLE" }, { status: 503 });
  const appId = process.env.WECHAT_MINIAPP_APP_ID;
  const appSecret = process.env.WECHAT_MINIAPP_APP_SECRET;
  if (!appId || !appSecret) return Response.json({ error: "小程序登录尚未配置", code: "UPSTREAM_UNAVAILABLE" }, { status: 503 });
  const client = clientKey(request);
  if (!take("wechat:session:" + client, client === "shared" ? 240 : 30, 60_000)) return throttled();
  try {
    const endpoint = new URL("https://api.weixin.qq.com/sns/jscode2session");
    endpoint.search = new URLSearchParams({ appid: appId, secret: appSecret, js_code: parsed.data.code, grant_type: "authorization_code" }).toString();
    const provider = await fetch(endpoint, { signal: AbortSignal.timeout(10_000), cache: "no-store", redirect: "error" });
    if (!provider.ok) throw new Error("Login provider unavailable");
    const wx = await provider.json() as { openid?: string; unionid?: string; errcode?: number };
    if (wx.errcode || typeof wx.openid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(wx.openid)) return Response.json({ error: "微信登录校验失败", code: "UNAUTHENTICATED", retryable: false }, { status: 401 });
    const existing = one<{ userId: string }>("SELECT m.userId FROM miniapp_accounts m JOIN user_settings u ON u.userId=m.userId AND u.key='verifiedMiniapp' AND u.value=m.openid WHERE m.openid=?", wx.openid);
    if (!existing) return Response.json({ ok: false, needsBinding: true, bindingToken: createMiniappBindingToken(wx.openid) }, { status: 200, headers: { "Cache-Control": "no-store" } });
    return Response.json({ ok: true, token: createBearerSession(existing.userId) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "微信登录服务暂时不可用", code: "UPSTREAM_UNAVAILABLE", retryable: true }, { status: 503 }); }
}

const bindSchema = z.object({
  bindingToken: z.string().min(1).max(512),
  code: z.string().trim().toLowerCase().regex(/^[0-9a-f]{16}$/),
});

export async function PUT(request: Request) {
  const parsed = bindSchema.safeParse(await loginJson(request));
  if (!parsed.success) return Response.json({ error: "请使用网页端生成的 16 位绑定码", code: "VALIDATION_ERROR" }, { status: 400 });
  const openid = verifyMiniappBindingToken(parsed.data.bindingToken);
  if (!openid) return Response.json({ error: "微信会话已过期，请重新登录", code: "UNAUTHENTICATED" }, { status: 401 });
  if (!process.env.WECHAT_MINIAPP_APP_ID || !process.env.WECHAT_MINIAPP_APP_SECRET)
    return Response.json({ error: "微信登录尚未配置" }, { status: 503 });
  const client = clientKey(request);
  if (!take("wechat:bind:" + openid, 10, 300_000) ||
      !take("wechat:client:" + client, client === "shared" ? 200 : 20, 60_000)) return throttled();
  const hash = createHash("sha256").update(parsed.data.code).digest("hex");
  const userId = transaction(() => {
    const user = one<{ id: string; email: string }>(
      `SELECT u.id,u.email FROM user_settings s JOIN users u ON u.id=s.userId
       WHERE s.key='miniappBinding' AND s.value=? AND s.updatedAt>?`,
      hash, new Date(Date.now() - 300_000).toISOString(),
    );
    if (!user) return null;
    const timestamp = now();
    // Legacy links were established by entering an email. Only rebind this verified web account.
    const other = one("SELECT userId FROM miniapp_accounts WHERE openid=? AND userId<>?", openid, user.id);
    if (other) return null;
    if (one("SELECT 1 FROM user_settings WHERE userId=? AND key='verifiedMiniapp'", user.id) ||
        one("SELECT 1 FROM miniapp_accounts WHERE openid=? AND userId<>?", openid, user.id)) return null;
    run("DELETE FROM miniapp_accounts WHERE userId=?", user.id);
    const result = run(
      `INSERT OR IGNORE INTO miniapp_accounts(openid,emailUserId,userId,createdAt,updatedAt)
       VALUES(?,?,?,?,?)`, openid, user.email, user.id, timestamp, timestamp,
    );
    if (!result.changes) throw new Error("Binding conflict");
    run("INSERT INTO user_settings VALUES(?,?,?,?)", user.id, "verifiedMiniapp", openid, timestamp);
    run("DELETE FROM user_settings WHERE userId=? AND key='miniappBinding'", user.id);
    return user.id;
  });
  if (!userId) return Response.json({ error: "绑定码无效、已过期或账户已绑定", code: "CONFLICT" }, { status: 409 });
  return Response.json({ ok: true, token: createBearerSession(userId) }, { headers: { "Cache-Control": "no-store" } });
}
