import { createHash, randomBytes } from "node:crypto";
import { currentUser } from "@/infrastructure/auth";
import { now, one, run } from "@/infrastructure/db";

export async function POST(request: Request) {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "bind")
    return Response.json({ error: "请在网页端生成绑定码" }, { status: 403 });
  if (!process.env.WECHAT_MINIAPP_APP_ID || !process.env.WECHAT_MINIAPP_APP_SECRET)
    return Response.json({ error: "小程序登录尚未配置" }, { status: 503 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "请先登录" }, { status: 401 });
  if (one("SELECT 1 FROM user_settings WHERE userId=? AND key='verifiedMiniapp'", user.id))
    return Response.json({ error: "已绑定微信，如需更换请先解除绑定" }, { status: 409 });
  const code = randomBytes(8).toString("hex");
  const hash = createHash("sha256").update(code).digest("hex");
  run(
    `INSERT INTO user_settings(userId,key,value,updatedAt) VALUES(?,'miniappBinding',?,?)
     ON CONFLICT(userId,key) DO UPDATE SET value=excluded.value,updatedAt=excluded.updatedAt`,
    user.id, hash, now(),
  );
  return Response.json({ code }, { headers: { "Cache-Control": "private, no-store" } });
}
