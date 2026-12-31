import { afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

// Run before importing any application module. Never initialize a real user database during tests.
const root = mkdtempSync(join(tmpdir(), "jobpilot-vitest-"));
for (const key of Object.keys(process.env)) {
  if (/^(JOBPILOT_|RESEND_|GOOGLE_OAUTH_|WECHAT_MINIAPP_|ALIPAY_)/.test(key)) delete process.env[key];
}
process.env.JOBPILOT_DATA_DIR = join(root, "db");
process.env.JOBPILOT_UPLOAD_DIR = join(root, "uploads");
process.env.JOBPILOT_CATALOG_SCHEDULER = "0";
process.env.JOBPILOT_JOB_FEEDS = '{"feeds":[]}';
const runtime = globalThis as typeof globalThis & { jobpilotDb?: DatabaseSync };
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("Use an explicit provider fixture in tests"); };

afterAll(() => {
  globalThis.fetch = originalFetch;
  runtime.jobpilotDb?.close();
  delete runtime.jobpilotDb;
  rmSync(root, { recursive: true, force: true });
});
