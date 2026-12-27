import { authenticated, json, problem } from "@/infrastructure/api";
import { clearSession } from "@/infrastructure/auth";
import { one, run, transaction } from "@/infrastructure/db";
import { drainCleanup, exportAccount, removeAccount } from "@/infrastructure/privacy";

export const GET = authenticated((request, user) => {
  if (request.headers.has("authorization")) return problem("请在网页端操作", 403);
  if (new URL(request.url).searchParams.get("export") === "json")
    return Response.json(exportAccount(user), { headers: {
      "Cache-Control": "private, no-store", "Content-Disposition": 'attachment; filename="jobpilot-data.json"',
    } });
  return json({
    wechat: !!one("SELECT 1 FROM miniapp_accounts WHERE userId=?", user.id),
    sessions: one("SELECT COUNT(*) n FROM sessions WHERE userId=? AND expiresAt>?", user.id, Date.now())?.n,
    google: !!one("SELECT 1 FROM user_secrets WHERE userId=? AND key='googleRefreshToken'", user.id),
    canBind: !!(process.env.WECHAT_MINIAPP_APP_ID && process.env.WECHAT_MINIAPP_APP_SECRET),
  });
});

export const POST = authenticated(async (request, user) => {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "account")
    return problem("请在网页端操作", 403);
  const input = await request.json().catch(() => null);
  if (input?.action === "logoutAll") {
    run("DELETE FROM sessions WHERE userId=?", user.id);
    await clearSession();
  } else if (input?.action === "unbind") {
    transaction(() => {
      run("DELETE FROM miniapp_accounts WHERE userId=?", user.id);
      run("DELETE FROM user_settings WHERE userId=? AND key IN ('verifiedMiniapp','miniappBinding')", user.id);
      run("DELETE FROM sessions WHERE userId=? AND channel='miniapp'", user.id);
    });
  } else if (input?.action === "disconnectGoogle") {
    transaction(() => {
      run("DELETE FROM user_secrets WHERE userId=? AND key='googleRefreshToken'", user.id);
      run("DELETE FROM user_settings WHERE userId=? AND key='authProvider'", user.id);
    });
  } else return problem("未知操作", 400);
  return json({ ok: true });
});

export const DELETE = authenticated(async (request, user) => {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "account")
    return problem("请在网页端操作", 403);
  const input = await request.json().catch(() => null);
  if (input?.confirm !== "注销账户" || input?.email !== user.email) return problem("请核对邮箱并输入注销账户", 400);
  const error = removeAccount(user);
  if (error) return problem(error, 409);
  await clearSession();
  await drainCleanup().catch(() => console.error("File cleanup pending"));
  return json({ ok: true });
});
