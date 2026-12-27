import { one } from "./db";

export const PASS_DAYS = 30;
export const AGREEMENT = "v1";
function httpsUrl(value?: string) {
  try {
    const url = new URL(value || "");
    if (url.protocol !== "https:" || url.username || url.password || /\.(example|invalid|test)$/i.test(url.hostname)) return "";
    return url.href;
  } catch { return ""; }
}

export function merchant() {
  const env = process.env;
  const appId = env.ALIPAY_APP_ID?.trim(), seller = env.ALIPAY_SELLER_ID?.trim();
  const privateKey = env.ALIPAY_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const alipayPublicKey = env.ALIPAY_PUBLIC_KEY?.replace(/\\n/g, "\n").trim();
  if (!appId || !seller || !privateKey || !alipayPublicKey || !/^\d{12,24}$/.test(appId) || !/^\d{12,24}$/.test(seller))
    return null;
  return { appId, seller, privateKey, alipayPublicKey };
}

export function operator() {
  const { JOBPILOT_OPERATOR: name, JOBPILOT_SUPPORT_EMAIL: email, JOBPILOT_STORAGE_REGION: region,
    JOBPILOT_FILING: filing, JOBPILOT_PRIVACY_DETAILS_URL: details } = process.env;
  return { name: name?.trim() || "", email: email?.trim() || "", region: region?.trim() || "",
    filing: filing?.trim() || "", details: httpsUrl(details) };
}

export function offer() {
  const price = Number(process.env.JOBPILOT_PRICE_FEN);
  const origin = process.env.JOBPILOT_PUBLIC_URL?.replace(/\/$/, "");
  const info = operator();
  if (process.env.JOBPILOT_SALES !== "1" || !merchant() || !httpsUrl(origin) || (process.env.JOBPILOT_SESSION_SECRET?.length || 0) < 32 || !info.name || !info.region ||
      !info.details || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(info.email) ||
      !origin || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) ||
      !Number.isSafeInteger(price) || price < 1 || price > 999900) return null;
  return { price, origin };
}

export function access(userId: string) {
  const active = one<{ validUntil: number }>(
    "SELECT validUntil FROM orders WHERE userId=? AND status='paid' AND validUntil>? ORDER BY validUntil DESC LIMIT 1",
    userId, Date.now(),
  );
  const sales = offer();
  return { validUntil: active?.validUntil ?? null, paid: !!active, price: sales?.price ?? null,
    // Free self-hosted mode never depends on a payment processor.
    included: process.env.JOBPILOT_SALES !== "1", days: PASS_DAYS };
}
