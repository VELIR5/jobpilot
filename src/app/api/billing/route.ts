import { authenticated, json, problem } from "@/infrastructure/api";
import { all } from "@/infrastructure/db";
import { take, throttled } from "@/infrastructure/limits";
import { access, AGREEMENT, operator } from "@/infrastructure/plans";
import { checkout, reconcile } from "@/infrastructure/payments";

export const GET = authenticated((request, user) => request.headers.has("authorization") ? problem("请在网页端查看订单", 403) : json({
  ...access(user.id), operator: operator(),
  orders: all("SELECT id,amountFen,status,createdAt,paidAt,validUntil FROM orders WHERE userId=? ORDER BY createdAt DESC LIMIT 20", user.id),
}));

export const POST = authenticated(async (request, user) => {
  if (request.headers.has("authorization")) return problem("请通过网页端开通", 403);
  if (!take("checkout:" + user.id, 8, 60000)) return throttled();
  const body = await request.json().catch(() => null);
  if (typeof body?.orderId === "string" && /^[0-9a-f]{32}$/.test(body.orderId)) {
    try {
      if (await reconcile(user.id, body.orderId)) return json({ ok: true });
    } catch { /* The browser never receives payment provider diagnostics. */ }
    return problem("暂时无法核对支付结果，请稍后刷新或联系支持。", 503);
  }
  if (body?.agreement !== AGREEMENT || !Number.isInteger(body?.price)) return problem("请确认订单与服务条款", 400);
  const data = checkout(user.id, body.price, body.mobile === true);
  return data ? json(data) : problem("订单或权益状态已变化，请刷新后重试", 409);
});
