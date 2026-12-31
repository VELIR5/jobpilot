import { AlipaySdk } from "alipay-sdk";
import { id, one, run, transaction } from "./db";
import { AGREEMENT, merchant, offer, PASS_DAYS } from "./plans";

type Order = { id: string; userId: string | null; amountFen: number; status: string; seller: string;
  appId: string; providerRef: string | null; createdAt: number; validUntil: number | null };

function client() {
  const config = merchant();
  if (!config) throw new Error("Payment unavailable");
  return new AlipaySdk({ appId: config.appId, privateKey: config.privateKey, alipayPublicKey: config.alipayPublicKey,
    signType: "RSA2", keyType: config.keyType, timeout: 8000 });
}

export function checkout(userId: string, amount: number, mobile: boolean) {
  const sales = offer(), config = sales && merchant();
  if (!sales || !config || amount !== sales.price) return null;
  const sdk = client();
  const at = Date.now();
  return transaction(() => {
    if (one("SELECT id FROM orders WHERE userId=? AND status='paid' AND validUntil>?", userId, at)) return null;
    let order = one<Order>(
      "SELECT * FROM orders WHERE userId=? AND status='pending' AND createdAt>? ORDER BY createdAt DESC LIMIT 1",
      userId, at - 30 * 60_000,
    );
    if (order && (order.amountFen !== amount || order.appId !== config.appId || order.seller !== config.seller)) return null;
    if (!order) {
      const number = id().replaceAll("-", "");
      run(`INSERT INTO orders(id,userId,amountFen,status,createdAt,seller,appId,agreement)
           VALUES(?,?,?,'pending',?,?,?,?)`, number, userId, amount, at, config.seller, config.appId, AGREEMENT);
      order = one<Order>("SELECT * FROM orders WHERE id=?", number)!;
    }
    const expire = new Date(order.createdAt + 30 * 60_000 + 8 * 3600_000).toISOString().slice(0, 19).replace("T", " ");
    const url = sdk.pageExecute(mobile ? "alipay.trade.wap.pay" : "alipay.trade.page.pay", "GET", {
      notifyUrl: sales.origin + "/api/billing/notify", returnUrl: sales.origin + "/profile?payment=return",
      bizContent: { product_code: mobile ? "QUICK_WAP_WAY" : "FAST_INSTANT_TRADE_PAY",
        subject: "JobPilot Pro · 30 天求职准备工具", total_amount: (amount / 100).toFixed(2),
        seller_id: config.seller, out_trade_no: order.id, time_expire: expire },
    });
    if (new URL(url).origin !== "https://openapi.alipay.com") throw new Error("Invalid payment gateway");
    return { id: order.id, url };
  });
}

function fen(value: unknown) {
  if (typeof value !== "string") return -1;
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) return -1;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function acceptNotification(fields: Record<string, string>) {
  const config = merchant();
  if (!config || fields.sign_type !== "RSA2" || fields.app_id !== config.appId || fields.seller_id !== config.seller ||
      !/^[0-9a-f]{32}$/.test(fields.out_trade_no) || !/^\d{8,64}$/.test(fields.trade_no) ||
      !client().checkNotifySignV2(fields)) return false;
  return settle(fields);
}

// The SDK authenticates both notification signatures and V3 query responses.
export async function reconcile(userId: string, number: string) {
  const config = merchant();
  const order = one<Order>("SELECT * FROM orders WHERE id=? AND userId=?", number, userId);
  if (!config || !order || config.seller !== order.seller || config.appId !== order.appId) return false;
  if (order.status === "closed") return true;
  const { data } = await client().curl<Record<string, string>>("POST", "/v3/alipay/trade/query", {
    body: { out_trade_no: order.id },
  });
  if (!data || data.out_trade_no !== number || typeof data.trade_no !== "string" || !/^\d{8,64}$/.test(data.trade_no) ||
      (data.seller_id && data.seller_id !== order.seller)) return false;
  return settle({ ...data, app_id: config.appId, seller_id: config.seller });
}

function settle(fields: Record<string, string>) {
  return transaction(() => {
    const order = one<Order>("SELECT * FROM orders WHERE id=?", fields.out_trade_no);
    if (!order || fields.app_id !== order.appId || fields.seller_id !== order.seller ||
        fen(fields.total_amount) !== order.amountFen || (order.providerRef && fields.trade_no !== order.providerRef)) return false;
    if (one("SELECT 1 FROM orders WHERE providerRef=? AND id<>?", fields.trade_no, order.id)) return false;
    const at = Date.now();
    if (fields.trade_status === "TRADE_CLOSED" || fen(fields.refund_fee || "") >= order.amountFen) {
      run("UPDATE orders SET status='closed',providerRef=?,closedAt=? WHERE id=? AND status<>'closed'",
        fields.trade_no, at, order.id);
      return true;
    }
    if (!["TRADE_SUCCESS", "TRADE_FINISHED"].includes(fields.trade_status)) return fields.trade_status === "WAIT_BUYER_PAY";
    if (order.status !== "pending") return true;
    // Do not silently issue a paid pass to a deleted account after a delayed callback.
    if (!order.userId) {
      run("UPDATE orders SET status='review',providerRef=?,paidAt=? WHERE id=? AND status='pending'", fields.trade_no, at, order.id);
      return true;
    }
    const last = one<{ until: number | null }>("SELECT MAX(validUntil) until FROM orders WHERE userId=? AND status='paid'", order.userId);
    const until = Math.max(at, last?.until || 0) + PASS_DAYS * 86400_000;
    run("UPDATE orders SET status='paid',providerRef=?,paidAt=?,validUntil=? WHERE id=? AND status='pending'",
      fields.trade_no, at, until, order.id);
    return true;
  });
}
