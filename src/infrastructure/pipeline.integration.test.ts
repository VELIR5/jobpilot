import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { id, now, one, run } from "./db";
import { getCatalogStatus, refreshJobCatalog } from "./job-catalog";
import { findOrCreateOAuthUser } from "./auth";
import { GET as snapshot } from "@/app/api/state/route";
import { POST as match } from "@/app/api/matches/route";
import { POST as select } from "@/app/api/matches/select/route";
import { POST as queue, PATCH as changeTask } from "@/app/api/applications/route";
import { POST as processTask } from "@/app/api/applications/process/route";
import { POST as report, PATCH as moderate } from "@/app/api/reports/route";
import { GET as operations } from "@/app/api/operations/route";
import { POST as manual } from "@/app/api/applications/manual/route";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const identity = vi.hoisted(() => ({ id: "", email: "", role: "user" }));
vi.mock("./auth", async importOriginal => ({
  ...await importOriginal<typeof import("./auth")>(),
  requireUser: async () => ({ ...identity }),
}));
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34", family: 4 }] }));
const feed = { id: "pipeline", name: "Fixture", url: "https://careers.fixture.test/feed", kind: "json" as const, official: true, enabled: true };
const posting = { id: "job-a", company: "Fixture Studio", title: "Platform engineer", city: "广州",
  description: "Build and maintain an internal Python platform.", sourceUrl: "https://careers.fixture.test/1",
  applicationEmail: "apply@example.test" };
let version: string;
function req(path: string, body?: unknown, method = body ? "POST" : "GET") {
  return new Request("https://local.invalid/api/" + path, {
    method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
}
async function refresh(job = posting) {
  const result = await refreshJobCatalog({ feeds: [feed], includeWebSearch: false, fetchImpl: async () => Response.json([job]) });
  expect(result.status).toBe("success");
}
async function current() {
  const response = await snapshot(req("state?matchLimit=30"));
  expect(response.status).toBe(200);
  return response.json();
}
async function choose() {
  const result = (await current()).run.results[0];
  expect((await select(req("matches/select", { id: result.id, selected: true, visibleIds: [result.id] }))).status).toBe(200);
  return { result, body: { confirmations: [result.confirmationId], resumeVersionId: version } };
}
beforeEach(async () => {
  vi.stubEnv("JOBPILOT_SESSION_SECRET", id());
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("RESEND_FROM_ADDRESS", "relay@example.test");
  identity.email = id() + "@example.test";
  identity.role = "user";
  identity.id = findOrCreateOAuthUser(identity.email);
  const resume = id();
  version = id();
  const path = join(process.env.JOBPILOT_UPLOAD_DIR!, resume);
  mkdirSync(process.env.JOBPILOT_UPLOAD_DIR!, { recursive: true });
  writeFileSync(path, "fixture attachment");
  run("INSERT INTO resumes VALUES(?,?,?,?,?,?,?,?,?)", resume, "fixture.txt", "text/plain", path, 1, version, now(), now(), identity.id);
  run("INSERT INTO resume_versions VALUES(?,?,?,?,?,?)", version, resume, JSON.stringify({ skills: ["Python"] }), "[]", "user_confirmed", now());
  run("INSERT INTO preferences VALUES(?,?,?,?,?,?,?,?,?,?)", id(), "Platform Python", "广州", "Platform", "", "", 1, now(), now(), identity.id);
  await refresh();
  expect((await match(req("matches", {}))).status).toBe(200);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("preserves a selection on empty refresh and blocks stale confirmation after a material edit", async () => {
  const { body } = await choose();
  expect(await (await match(req("matches", {}))).json()).toMatchObject({ preserved: true });
  expect((await current()).run.results[0].selected).toBe(true);
  await refresh({ ...posting, city: "深圳", description: "New position and different work location." });
  expect((await queue(req("applications", body))).status).toBe(409);
  expect((await current()).tasks).toHaveLength(0);
});

it("requires owner review and stops queued mail when a job is hidden", async () => {
  const { result, body } = await choose();
  const created = await (await queue(req("applications", body))).json();
  expect(created.taskIds).toHaveLength(1);
  expect((await queue(req("applications", body))).status).toBe(409);
  const reporter = { ...identity };
  const reason = { resultId: result.id, reason: "信息不符" };
  expect((await report(req("reports", reason))).status).toBe(200);
  const action = (kind: string) => moderate(req("reports", { jobId: result.jobId, action: kind }, "PATCH"));
  expect((await action("hide")).status).toBe(403);
  identity.email = "operator@example.test";
  vi.stubEnv("JOBPILOT_OWNER_EMAIL", identity.email);
  identity.id = findOrCreateOAuthUser(identity.email);
  identity.role = "owner";
  const admin = await (await operations(req("operations"))).json();
  expect(admin.reports[0].reason).toBe("信息不符");
  expect(JSON.stringify(admin)).not.toContain(reporter.email);
  expect((await action("hide")).status).toBe(200);
  await refresh();
  expect(getCatalogStatus().freshJobCount).toBe(0);
  const owner = { ...identity };
  Object.assign(identity, reporter);
  const network = vi.spyOn(globalThis, "fetch");
  const response = await processTask(req("applications/process", { id: created.taskIds[0], confirmed: true }));
  expect(await response.json()).toMatchObject({ ok: false, status: "FAILED" });
  expect(network).not.toHaveBeenCalled();
  expect((await current()).tasks[0].applicationUrl).toBeNull();
  Object.assign(identity, owner);
  expect((await action("restore")).status).toBe(200);
});

it("prevents concurrent claims and preserves the reviewed recipient and version", async () => {
  const { body } = await choose();
  const { taskIds } = await (await queue(req("applications", body))).json();
  const network = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "receipt" }));
  const send = () => processTask(req("applications/process", { id: taskIds[0], confirmed: true }));
  const responses = await Promise.all([send(), send()]);
  expect(responses.some(r => r.ok)).toBe(true);
  expect(network).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(String(network.mock.calls[0][1]?.body));
  expect(payload.to).toEqual([posting.applicationEmail]);
  expect(payload.bcc).toEqual([identity.email]);
  expect((await current()).tasks[0]).toMatchObject({ status: "SUCCESS", attempts: 1, resumeVersionId: version });
  await send();
  expect(network).toHaveBeenCalledTimes(1);
});

it("treats distinct manual addresses as separate tasks and never blindly retries an unknown delivery", async () => {
  const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connection lost"));
  const apply = (to: string) => manual(req("applications/manual", { to, confirmed: true, resumeVersionId: version }));
  const first = await (await apply("apply.jobs@example.test")).json();
  expect(first.status).toBe("FAILED");
  expect(one("SELECT errorCode FROM application_tasks WHERE id=?", first.taskId)?.errorCode).toBe("DELIVERY_UNKNOWN");
  expect((await (await apply("apply.jobs@example.test")).json()).created).toBe(false);
  const second = await (await apply("applyjobs@example.test")).json();
  expect(second.taskId).not.toBe(first.taskId);
  expect(network).toHaveBeenCalledTimes(2);
});

it("does not generate email tasks or expose recipients in manual-only mode", async () => {
  vi.stubEnv("JOBPILOT_ENABLE_DELIVERY", "0");
  const { result, body } = await choose();
  expect(result.job.applicationEmail).toBeNull();
  const created = await (await queue(req("applications", body))).json();
  expect(created.taskIds).toEqual([]);
  expect((await current()).tasks[0]).toMatchObject({ status: "NEEDS_USER", adapter: "manual" });
});

it("rejects a selection after its posting expires", async () => {
  const { result } = await choose();
  run("UPDATE jobs SET expiresAt=? WHERE id=?", new Date(Date.now() - 1).toISOString(), result.jobId);
  const response = await select(req("matches/select", { id: result.id, selected: true, visibleIds: [result.id] }));
  expect(response.status).toBe(409);
  expect((await current()).run.results).toEqual([]);
});

it("invalidates selections and confirmations after a preference change", async () => {
  const { result, body } = await choose();
  run("INSERT INTO preferences VALUES(?,?,?,?,?,?,?,?,?,?)", id(), "New preference", "深圳", "Other", "", "", 1, now(), now(), identity.id);
  expect((await select(req("matches/select", { id: result.id, selected: true, visibleIds: [result.id] }))).status).toBe(409);
  expect((await queue(req("applications", body))).status).toBe(409);
  expect((await current()).run.results).toEqual([]);
});

it("keeps the app views bounded and reserves full details for the requested record", async () => {
  const { result, body } = await choose();
  const view = async (name: string) => (await snapshot(req("state?matchLimit=30&view=" + name))).json();
  const full = await current();
  const home = await view("home");
  expect(JSON.stringify(home).length).toBeLessThan(JSON.stringify(full).length / 2);
  expect(home).toMatchObject({ taskCount: 0, resume: { confirmed: true }, preference: true });
  expect(home.resume.versions).toBeUndefined();
  expect(home.run).toBeUndefined();
  expect(await view("preferences")).toEqual({ preference: expect.objectContaining({ city: "广州" }) });
  expect((await view("resume")).resume.versions[0].id).toEqual(version);
  const compact = await view("matches");
  expect(compact.run.results[0].confirmationId).toBe(result.confirmationId);
  expect(compact.run.results[0].job.description).toBeUndefined();
  expect((await view("detail&id=" + result.id)).run.results[0].job.description).toBe(posting.description);
  expect((await view("detail&id=" + id())).run.results).toEqual([]);
  const { taskIds } = await (await queue(req("applications", body))).json();
  for (let index = 0; index < 30; index++) {
    run(`INSERT INTO application_tasks(id,jobId,resumeVersionId,idempotencyKey,status,adapter,createdAt,updatedAt,userId)
         VALUES(?,?,?,?,?,?,?,?,?)`, id(), result.jobId, version, id(), "WAITING", "email", now(), now(), identity.id);
  }
  const first = await view("applications");
  const second = await view("applications&page=2");
  expect(first.tasks).toHaveLength(30);
  expect(first.hasMore).toBe(true);
  expect(second.hasMore).toBe(false);
  expect(second.tasks.map((t: { id: string }) => t.id)).toEqual(taskIds);
  expect(first.tasks[0].history).toBeUndefined();
  expect((await view("overview")).waitingCount).toBe(31);
});

it("rejects a version that points outside the configured attachment directory", async () => {
  const { body } = await choose();
  const { taskIds } = await (await queue(req("applications", body))).json();
  run("UPDATE resumes SET filePath=? WHERE userId=?", "unrelated-file.txt", identity.id);
  const network = vi.spyOn(globalThis, "fetch");
  const response = await processTask(req("applications/process", { id: taskIds[0], confirmed: true }));
  expect(await response.json()).toMatchObject({ ok: false, status: "FAILED" });
  expect(network).not.toHaveBeenCalled();
});

it("does not dispatch a queued posting after its description or location changes", async () => {
  const { body } = await choose();
  const { taskIds } = await (await queue(req("applications", body))).json();
  await refresh({ ...posting, description: "Changed duties: maintain hardware at a new work site." });
  const network = vi.spyOn(globalThis, "fetch");
  const response = await processTask(req("applications/process", { id: taskIds[0], confirmed: true }));
  expect(await response.json()).toMatchObject({ ok: false, status: "FAILED" });
  expect(one("SELECT errorCode FROM application_tasks WHERE id=?", taskIds[0]).errorCode).toBe("JOB_UNAVAILABLE");
  expect(network).not.toHaveBeenCalled();
});

it("records and reopens a manual application without generating a delivery receipt", async () => {
  vi.stubEnv("JOBPILOT_ENABLE_DELIVERY", "0");
  const { body } = await choose();
  const created = await (await queue(req("applications", body))).json();
  const id = created.statuses[0].id;
  const update = (action: string) => changeTask(req("applications", { id, action }, "PATCH"));
  const network = vi.spyOn(globalThis, "fetch");
  expect((await update("completed")).status).toBe(200);
  expect((await update("completed")).status).toBe(409);
  expect((await current()).tasks[0]).toMatchObject({ status: "MANUAL_DONE", providerReference: null, submittedAt: null });
  expect((await (await snapshot(req("state?view=overview"))).json()).waitingCount).toBe(0);
  expect((await update("reopen")).status).toBe(200);
  expect((await current()).tasks[0].status).toBe("NEEDS_USER");
  expect(network).not.toHaveBeenCalled();
});
