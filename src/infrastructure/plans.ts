import { publicHttps, readMerchant, salesPrice, usableEmail } from "./merchant.mjs";
import { one } from "./db";

export const PASS_DAYS = 30;
export const AGREEMENT = "v1";
export const merchant = readMerchant;

export function operator() {
  const { JOBPILOT_OPERATOR: name, JOBPILOT_SUPPORT_EMAIL: email, JOBPILOT_STORAGE_REGION: region,
    JOBPILOT_FILING: filing, JOBPILOT_PRIVACY_DETAILS_URL: details } = process.env;
  return { name: name?.trim() || "", email: email?.trim() || "", region: region?.trim() || "",
    filing: filing?.trim() || "", details: publicHttps(details) ? details! : "" };
}

export function offer() {
  if (process.env.JOBPILOT_SALES !== "1") return null;
  const price = salesPrice(process.env.JOBPILOT_PRICE_FEN);
  const origin = process.env.JOBPILOT_PUBLIC_URL?.replace(/\/$/, "");
  const info = operator();
  if (!price || !origin || !publicHttps(origin) || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) ||
      (process.env.JOBPILOT_SESSION_SECRET?.length || 0) < 32 || !info.name || !info.region ||
      !info.details || !usableEmail(info.email) || !merchant()) return null;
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
