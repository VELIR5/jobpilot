import { gateFormat } from "../src/infrastructure/gate-format.mjs";
import { existsSync, readFileSync } from "node:fs";
import { publicHttps as https, readMerchant, salesPrice, usableEmail as email } from "../src/infrastructure/merchant.mjs";
import { isAbsolute } from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");
const e = process.env;
const activation = process.argv.includes("--activation");
const production = process.argv.includes("--production") || process.argv.includes("--live");
const sales = e.JOBPILOT_SALES === "1";
const checks = [];
function inspect(label, ok, required = true) {
  checks.push({ label, ok: !!ok, required });
}
const [major, minor] = process.versions.node.split(".").map(Number);
inspect("Node.js >= 22.16", major > 22 || major === 22 && minor >= 16);
inspect("Random session secret configured (length only)", e.JOBPILOT_SESSION_SECRET?.length >= 32 && e.JOBPILOT_SESSION_SECRET !== "random-session-signing-secret");
const modernGate = gateFormat.test(e.JOBPILOT_ACCESS_PASSWORD_HASH || "");
inspect("Scrypt access gate (npm run gate:set) or explicit public signup", e.JOBPILOT_PUBLIC_SIGNUP === "1" || modernGate);
const resend = !!(e.RESEND_API_KEY && email(e.RESEND_FROM_ADDRESS));
const google = !!(e.GOOGLE_OAUTH_CLIENT_ID && e.GOOGLE_OAUTH_CLIENT_SECRET && e.JOBPILOT_PUBLIC_URL);
inspect("Verified login provider configured", resend || google);
inspect("Resend configuration", resend, false);
inspect("Google configuration", google, false);
inspect("WeChat configuration", e.WECHAT_MINIAPP_APP_ID && e.WECHAT_MINIAPP_APP_SECRET, false);
inspect("Public HTTPS origin", https(e.JOBPILOT_PUBLIC_URL) && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(e.JOBPILOT_PUBLIC_URL), production || sales || activation);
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
} catch { inspect("Catalog JSON is readable", false, !activation && e.JOBPILOT_ENABLE_CATALOG !== "0"); }
const web = e.JOBPILOT_CATALOG_WEB_SEARCH === "1" && https(e.JOBPILOT_MODEL_BASE_URL) && e.JOBPILOT_MODEL_NAME && e.JOBPILOT_MODEL_API_KEY;
const hosted = e.JOBPILOT_PUBLIC_SIGNUP === "1" || sales;
const catalog = e.JOBPILOT_ENABLE_CATALOG === "1" || (!hosted && e.JOBPILOT_ENABLE_CATALOG === undefined);
const delivery = e.JOBPILOT_ENABLE_DELIVERY === "1" || (!hosted && e.JOBPILOT_ENABLE_DELIVERY === undefined);
console.log("Catalog " + (catalog ? "on" : "off") + ", email applications " + (delivery ? "on" : "off") + ", sales " + (sales ? "on" : "off"));
if (catalog) inspect("Job source or background collector configured", feed || web, production);
if (sales) {
  inspect("Positive price in fen", salesPrice(e.JOBPILOT_PRICE_FEN));
  inspect("Alipay identifiers and distinct, parseable RSA keys", readMerchant(e));
}
for (const { label, ok, required } of checks) console.log("[" + (ok ? "OK" : required ? "MISSING" : "OPTIONAL") + "] " + label);
console.log("Configuration only. No payments, messages or provider requests were made.");
if (checks.some(c => c.required && !c.ok)) process.exitCode = 1;
