// A fresh, loopback-only runtime with no mail, payments, login provider or catalog.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { strict as assert } from "node:assert";
import { setTimeout as delay } from "node:timers/promises";

if ((await readdir(".")).some(name => /^\.env(?:\.production)?(?:\.local)?$/.test(name)))
  throw new Error("Run the smoke check from a clean build without .env files");
const root = await mkdtemp(join(tmpdir(), "jobpilot-smoke-"));
const sha = randomBytes(20).toString("hex");
const origin = "http://127.0.0.1:3189";
const sessionSecret = randomBytes(32).toString("hex");
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3189"], {
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    PATH: process.env.PATH, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    JOBPILOT_RELEASE_SHA: sha, JOBPILOT_PUBLIC_URL: origin, JOBPILOT_PUBLIC_SIGNUP: "1",
    JOBPILOT_DATA_DIR: join(root, "data"), JOBPILOT_UPLOAD_DIR: join(root, "uploads"),
    JOBPILOT_SESSION_SECRET: sessionSecret, JOBPILOT_SALES: "0",
    JOBPILOT_ENABLE_DELIVERY: "0", JOBPILOT_ENABLE_CATALOG: "0", JOBPILOT_CATALOG_SCHEDULER: "0",
    JOBPILOT_CATALOG_WEB_SEARCH: "0", RESEND_API_KEY: "", RESEND_FROM_ADDRESS: "",
    GOOGLE_OAUTH_CLIENT_ID: "", GOOGLE_OAUTH_CLIENT_SECRET: "", WECHAT_MINIAPP_APP_ID: "",
    WECHAT_MINIAPP_APP_SECRET: "", JOBPILOT_INVITE_PASSWORD_HASH: "", JOBPILOT_OWNER_EMAIL: "",
  },
});
const exit = once(child, "exit");
function get(path) {
  return fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(5000) });
}
try {
  let health;
  for (let attempt = 0; attempt < 40 && child.exitCode === null; attempt++) {
    try { health = await get("/api/health"); if (health.ok) break; } catch { /* Starting. */ }
    await delay(500);
  }
  assert.equal(health?.status, 200);
  assert.equal((await health.json()).releaseSha, sha);
  for (const [path, title] of [["/welcome", "下一步"], ["/plans", "功能与价格"], ["/invite", "登录求职工作台"],
      ["/terms", "服务条款"], ["/privacy", "隐私说明"]]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).includes(title), path);
  }
  for (const path of ["/api/state", "/api/account", "/api/resumes", "/api/opportunities", "/api/billing", "/api/operations"]) {
    const response = await get(path);
    assert.equal(response.status, 401, path);
    assert.match(response.headers.get("content-type") || "", /application\/json/);
  }
  console.log("Production smoke passed: release metadata, 5 public pages and 6 protected APIs.");
  if (process.argv.includes("--browser")) {
    // Use the same account/session code as the application with only the disposable database.
    process.env.JOBPILOT_DATA_DIR = join(root, "data");
    process.env.JOBPILOT_UPLOAD_DIR = join(root, "uploads");
    process.env.JOBPILOT_SESSION_SECRET = sessionSecret;
    process.env.JOBPILOT_OWNER_EMAIL = "";
    process.env.JOBPILOT_INVITE_PASSWORD_HASH = "";
    const { findOrCreateOAuthUser, sessionCookie } = await import("../src/infrastructure/auth.ts");
    const fixture = sessionCookie(findOrCreateOAuthUser("fixture@example.test"));
    const { db } = await import("../src/infrastructure/db.ts");
    try {
      const { verifyInChrome } = await import("./smoke-browser.mjs");
      await verifyInChrome(origin, fixture);
      for (const table of ["users", "sessions", "opportunities", "resumes", "resume_versions", "file_cleanup"])
        assert.equal(db.prepare("SELECT COUNT(*) n FROM " + table).get().n, 0, table);
      assert.deepEqual(await readdir(join(root, "uploads")), []);
    } finally {
      db.close();
    }
  }
} finally {
  if (child.exitCode === null) child.kill("SIGTERM");
  await exit;
  await rm(root, { recursive: true, force: true });
}
