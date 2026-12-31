import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { AlipaySdk } from "alipay-sdk";
import { id, one, run } from "./db";
import { checkout, reconcile } from "./payments";
import { access, offer } from "./plans";
import { POST as notify } from "@/app/api/billing/notify/route";

const appId = "2026000000000123", seller = "2088000000000123";
let provider: KeyObject, appPrivate: string, providerPublic: string;
let user: string;
beforeAll(() => {
  const app = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  provider = pair.privateKey;
  appPrivate = app.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  providerPublic = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
});
beforeEach(() => {
  user = id();
  run("INSERT INTO users VALUES(?,?,?,?,?,?)", user, user + "@example.test", "", "disabled", "user", new Date().toISOString());
  const config = {
    ALIPAY_APP_ID: appId, ALIPAY_SELLER_ID: seller, ALIPAY_PRIVATE_KEY: appPrivate,
    ALIPAY_PUBLIC_KEY: providerPublic, JOBPILOT_SESSION_SECRET: id(), JOBPILOT_SALES: "1",
    JOBPILOT_PRICE_FEN: "1980", JOBPILOT_PUBLIC_URL: "https://pay.jobpilot-fixture.org",
    JOBPILOT_OPERATOR: "Fixture", JOBPILOT_STORAGE_REGION: "Local", JOBPILOT_SUPPORT_EMAIL: "support@jobpilot-fixture.org",
    JOBPILOT_PRIVACY_DETAILS_URL: "https://pay.jobpilot-fixture.org/privacy",
  };
  for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers(); });

function fields(order: string, overrides: Record<string, string> = {}) {
  return { app_id: appId, seller_id: seller, out_trade_no: order, total_amount: "19.80",
    trade_status: "TRADE_SUCCESS", trade_no: String(Date.now()) + String(Math.floor(Math.random() * 1e6)).padStart(6, "0"),
    ...overrides };
}
async function callback(data: Record<string, string>, tamper?: (body: URLSearchParams) => void) {
  const payload = Object.keys(data).sort().map(key => key + "=" + data[key]).join("&");
  const signature = sign("RSA-SHA256", Buffer.from(payload), provider).toString("base64");
  const post = new URLSearchParams({ ...data, sign: signature, sign_type: "RSA2" });
  tamper?.(post);
  return notify(new Request("https://local.invalid/api/billing/notify", { method: "POST", body: post }));
}
describe("Alipay workflows with local fixture keys and no external traffic", () => {
  it("produces a signed desktop and mobile checkout for the same pending order", () => {
    const order = checkout(user, 1980, false)!;
    const mobile = checkout(user, 1980, true)!;
    expect(mobile.id).toBe(order.id);
    const params = new URL(order.url).searchParams;
    expect(params.get("method")).toBe("alipay.trade.page.pay");
    expect(new URL(mobile.url).searchParams.get("method")).toBe("alipay.trade.wap.pay");
    expect(params.get("notify_url")).toBe("https://pay.jobpilot-fixture.org/api/billing/notify");
    expect(JSON.parse(params.get("biz_content")!)).toMatchObject({ out_trade_no: order.id, total_amount: "19.80", seller_id: seller });
    expect(access(user).paid).toBe(false);
    expect(checkout(user, 1, false)).toBeNull();
  });
  it("does not advertise sales if the key, operator, hostname or price is invalid", () => {
    expect(offer()?.price).toBe(1980);
    for (const [key, value] of [["ALIPAY_PRIVATE_KEY", "missing"], ["ALIPAY_KEY_TYPE", "unknown"],
      ["JOBPILOT_SUPPORT_EMAIL", "support@example.org"], ["JOBPILOT_PRIVACY_DETAILS_URL", "https://localhost/privacy"],
      ["JOBPILOT_PRICE_FEN", "19.80"], ["JOBPILOT_PRICE_FEN", "1e3"], ["JOBPILOT_SALES", "0"]]) {
      const original = process.env[key];
      vi.stubEnv(key, value);
      expect(offer(), key).toBeNull();
      vi.stubEnv(key, original);
    }
  });
  it("rejects a changed payload, duplicated field, wrong seller or amount without credit", async () => {
    const order = checkout(user, 1980, false)!;
    const payment = fields(order.id);
    expect((await callback(payment, p => p.set("total_amount", "99"))).status).toBe(400);
    expect((await callback(payment, p => p.append("seller_id", seller))).status).toBe(400);
    expect((await callback({ ...payment, seller_id: "2088000000000999" })).status).toBe(400);
    expect((await callback({ ...payment, total_amount: "0.01" })).status).toBe(400);
    expect(access(user).paid).toBe(false);
  });
  it("credits a paid order only once and keeps a refunded order closed on late success", async () => {
    const order = checkout(user, 1980, false)!;
    const payment = fields(order.id);
    const sent = await callback(payment);
    expect(await sent.text()).toBe("success");
    const until = access(user).validUntil!;
    expect(until).toBeGreaterThan(Date.now());
    vi.useFakeTimers();
    vi.advanceTimersByTime(60000);
    expect((await callback(payment)).status).toBe(200);
    expect(access(user).validUntil).toBe(until);
    expect(checkout(user, 1980, false)).toBeNull();
    expect((await callback({ ...payment, refund_fee: "19.80", trade_status: "TRADE_CLOSED" })).status).toBe(200);
    expect((await callback(payment)).status).toBe(200);
    expect(access(user).paid).toBe(false);
  });
  it("rejects a transaction reference that belongs to a different order", async () => {
    const first = checkout(user, 1980, false)!;
    const payment = fields(first.id);
    await callback({ ...payment, trade_status: "TRADE_CLOSED" });
    const second = checkout(user, 1980, false)!;
    expect((await callback({ ...payment, out_trade_no: second.id })).status).toBe(400);
    expect(access(user).paid).toBe(false);
  });
  it("allows only the owner to reconcile and verifies returned amount and order", async () => {
    const order = checkout(user, 1980, false)!;
    const payment = fields(order.id);
    const query = vi.spyOn(AlipaySdk.prototype, "curl").mockResolvedValue({
      data: { ...payment, total_amount: "19.81" }, responseHttpStatus: 200, traceId: "fixture",
    });
    expect(await reconcile(id(), order.id)).toBe(false);
    expect(query).not.toHaveBeenCalled();
    expect(await reconcile(user, order.id)).toBe(false);
    query.mockResolvedValue({ data: payment, responseHttpStatus: 200, traceId: "fixture" });
    expect(await reconcile(user, order.id)).toBe(true);
    expect(access(user).paid).toBe(true);
    vi.useFakeTimers();
    vi.advanceTimersByTime(31 * 86400_000);
    expect(access(user).paid).toBe(false);
  });
  it("flags payments that arrive after account deletion for settlement review", async () => {
    const order = checkout(user, 1980, false)!;
    run("DELETE FROM users WHERE id=?", user);
    const payment = fields(order.id);
    expect((await callback(payment)).status).toBe(200);
    expect(one("SELECT status,userId,validUntil FROM orders WHERE id=?", order.id)).toMatchObject({
      userId: null, status: "review", validUntil: null,
    });
    expect((await callback({ ...payment, trade_status: "TRADE_CLOSED" })).status).toBe(200);
    expect(one("SELECT status FROM orders WHERE id=?", order.id)?.status).toBe("closed");
  });
});
