import { createHash, randomBytes } from "node:crypto";
import { currentUser } from "@/infrastructure/auth";
import { now, run } from "@/infrastructure/db";

export async function POST(request: Request) {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "bind")
    return Response.json({ error: "请在网页端生成绑定码" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "请先登录" }, { status: 401 });
  const code = randomBytes(8).toString("hex");
  const hash = createHash("sha256").update(code).digest("hex");
  run(
    `INSERT INTO user_settings(userId,key,value,updatedAt) VALUES(?,'miniappBinding',?,?)
     ON CONFLICT(userId,key) DO UPDATE SET value=excluded.value,updatedAt=excluded.updatedAt`,
    user.id, hash, now(),
  );
  return Response.json({ code }, { headers: { "Cache-Control": "private, no-store" } });
}
