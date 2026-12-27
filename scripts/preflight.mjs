import { existsSync, readFileSync } from "node:fs";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { isAbsolute } from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");
const e = process.env;
const production = process.argv.includes("--production") || process.argv.includes("--live");
const sales = e.JOBPILOT_SALES === "1";
const checks = [];
function inspect(label, ok, required = true) {
  checks.push({ label, ok: !!ok, required });
}
function https(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password &&
      !/^(localhost|127\.0\.0\.1)$|\.(?:example|invalid|test)$/i.test(u.hostname);
  } catch { return false; }
}
const email = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s || "") && !/@example\.|\.(example|invalid|test)$/i.test(s);
const [major, minor] = process.versions.node.split(".").map(Number);
inspect("Node.js >= 22.16", major > 22 || major === 22 && minor >= 16);
inspect("Random session secret configured (length only)", e.JOBPILOT_SESSION_SECRET?.length >= 32 && e.JOBPILOT_SESSION_SECRET !== "random-session-signing-secret");
inspect("Shared gate configured or public registration selected", e.JOBPILOT_PUBLIC_SIGNUP === "1" || (/^[0-9a-f]{64}$/.test(e.JOBPILOT_ACCESS_PASSWORD_HASH || "") && e.JOBPILOT_ACCESS_PASSWORD_HASH !== "0ed4c516fef5f76ac74edbf6260f7c90b6e02c0cc74e899620b21d3d9214441c"));
const resend = !!(e.RESEND_API_KEY && email(e.RESEND_FROM_ADDRESS));
const google = !!(e.GOOGLE_OAUTH_CLIENT_ID && e.GOOGLE_OAUTH_CLIENT_SECRET && e.JOBPILOT_PUBLIC_URL);
inspect("Verified login provider configured", resend || google);
inspect("Resend configuration", resend, false);
inspect("Google configuration", google, false);
inspect("WeChat configuration", e.WECHAT_MINIAPP_APP_ID && e.WECHAT_MINIAPP_APP_SECRET, false);
inspect("Public HTTPS origin", https(e.JOBPILOT_PUBLIC_URL) && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(e.JOBPILOT_PUBLIC_URL), production || sales);
inspect("Operator and support mailbox", e.JOBPILOT_OPERATOR?.trim() && email(e.JOBPILOT_SUPPORT_EMAIL), production || sales);
inspect("Storage region and policy details", e.JOBPILOT_STORAGE_REGION?.trim() && https(e.JOBPILOT_PRIVACY_DETAILS_URL), production || sales);
inspect("Owner mailbox", email(e.JOBPILOT_OWNER_EMAIL), production);
inspect("Persistent database and upload directories", [e.JOBPILOT_DATA_DIR, e.JOBPILOT_UPLOAD_DIR].every(v => v && isAbsolute(v)), production);
let feed = false;
try {
  const raw = e.JOBPILOT_JOB_FEEDS || (existsSync("config/job-feeds.json") ? readFileSync("config/job-feeds.json","utf8") : "");
  if (raw) {
    const parsed = JSON.parse(raw);
    feed = (Array.isArray(parsed) ? parsed : parsed.feeds).some(f => f.enabled !== false && f.id && f.name && https(f.url));
  }
} catch { inspect("Catalog JSON is readable", false); }
const web = e.JOBPILOT_CATALOG_WEB_SEARCH === "1" && https(e.JOBPILOT_MODEL_BASE_URL) && e.JOBPILOT_MODEL_NAME && e.JOBPILOT_MODEL_API_KEY;
const hosted = e.JOBPILOT_PUBLIC_SIGNUP === "1" || sales;
const catalog = e.JOBPILOT_ENABLE_CATALOG === "1" || (!hosted && e.JOBPILOT_ENABLE_CATALOG === undefined);
const delivery = e.JOBPILOT_ENABLE_DELIVERY === "1" || (!hosted && e.JOBPILOT_ENABLE_DELIVERY === undefined);
console.log("Catalog " + (catalog ? "on" : "off") + ", email applications " + (delivery ? "on" : "off") + ", sales " + (sales ? "on" : "off"));
if (catalog) inspect("Job source or background collector configured", feed || web, production);
if (sales) {
  const price = Number(e.JOBPILOT_PRICE_FEN);
  inspect("Positive price in fen", Number.isSafeInteger(price) && price >= 1 && price <= 999900);
  inspect("Alipay application and seller identifiers", [e.ALIPAY_APP_ID,e.ALIPAY_SELLER_ID].every(v => /^\d{12,24}$/.test(v || "")));
  let keys = false;
  try {
    const { AlipaySdk } = await import("alipay-sdk");
    const sdk = new AlipaySdk({ appId:e.ALIPAY_APP_ID, privateKey:e.ALIPAY_PRIVATE_KEY.replace(/\\n/g,"\n"),
      alipayPublicKey:e.ALIPAY_PUBLIC_KEY.replace(/\\n/g,"\n"), signType:"RSA2", keyType:e.ALIPAY_KEY_TYPE || "PKCS8" });
    const privateKey = createPrivateKey(sdk.config.privateKey), publicKey = createPublicKey(sdk.config.alipayPublicKey);
    keys = [privateKey,publicKey].every(k => k.asymmetricKeyType === "rsa" && k.asymmetricKeyDetails.modulusLength >= 2048) &&
      !createPublicKey(privateKey).equals(publicKey);
  } catch { /* Never print key material or provider errors. */ }
  inspect("Distinct RSA merchant and provider keys are parseable", keys);
}
for (const { label, ok, required } of checks) console.log("[" + (ok ? "OK" : required ? "MISSING" : "OPTIONAL") + "] " + label);
console.log("Configuration only. No payments, messages or provider requests were made.");
if (checks.some(c => c.required && !c.ok)) process.exitCode = 1;
