import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { id, now, one, run } from "./db";
import { createBearerSession, createMiniappBindingToken, findOrCreateOAuthUser, sessionCookie, verifyBearerSession, verifyMiniappBindingToken } from "./auth";
import { maintainRuntime } from "./maintenance";
import { POST as invite } from "@/app/api/invite/route";
import { GET as state } from "@/app/api/state/route";
import { POST as upload } from "@/app/api/resume/route";
import { POST as confirm } from "@/app/api/resume/confirm/route";
import * as library from "@/app/api/resumes/route";
import * as backup from "@/app/api/opportunities/backup/route";
import * as board from "@/app/api/opportunities/route";
import * as account from "@/app/api/account/route";
import { POST as insights } from "@/app/api/insights/route";
import { POST as bindCode } from "@/app/api/miniapp/binding/route";
import { PUT as bind } from "@/app/api/miniapp/session/route";
import { POST as send } from "@/app/api/applications/process/route";
import { POST as manual } from "@/app/api/applications/manual/route";
import { PATCH as changeTask } from "@/app/api/applications/route";
import { GET as billing } from "@/app/api/billing/route";

const browser = vi.hoisted(() => ({ cookie: "", bearer: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => browser.cookie ? { value: browser.cookie } : undefined,
    set: (_name: string, value: string) => { browser.cookie = value; },
    delete: () => { browser.cookie = ""; },
  }),
  headers: async () => new Headers(browser.bearer ? { Authorization: "Bearer " + browser.bearer } : {}),
}));

function request(path: string, method = "GET", data?: unknown, action = "account") {
  const headers = new Headers({ "X-JobPilot-Action": action, "Content-Type": "application/json" });
  if (browser.bearer) headers.set("authorization", "Bearer " + browser.bearer);
  return new Request("https://local.invalid/api/" + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
}
function login() {
  const email = id() + "@example.test";
  const user = findOrCreateOAuthUser(email);
  browser.cookie = sessionCookie(user).value;
  return { user, email, cookie: browser.cookie };
}
async function resume() {
  const form = new FormData();
  form.set("file", new File(["Skills: SQL and Python. Built an analytics dashboard with Python."], "resume.txt", { type: "text/plain" }));
  const uploaded = await upload(new Request("https://local.invalid/api/resume", { method: "POST", body: form }));
  expect(uploaded.status).toBe(200);
  const result = await uploaded.json();
  const accepted = await confirm(request("resume/confirm", "POST", {
    resumeId: result.id, versionId: result.versions[0].id, parsed: { skills: ["SQL", "Python"], summary: "Built reports using SQL" },
  }));
  expect(accepted.status).toBe(200);
  return { id: result.id, version: (await accepted.json()).versionId };
}

beforeEach(() => {
  browser.cookie = ""; browser.bearer = "";
  vi.stubEnv("JOBPILOT_SESSION_SECRET", id());
  vi.stubEnv("WECHAT_MINIAPP_APP_ID", "fixture");
  vi.stubEnv("WECHAT_MINIAPP_APP_SECRET", "fixture");
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("account lifecycle using a disposable SQLite database", () => {
  it("verifies a mailbox only once and enforces the resend cooldown", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("RESEND_FROM_ADDRESS", "sender@example.test");
    const transport = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "accepted" }));
    const body = { email: id() + "@example.test", consent: true };
    expect((await invite(request("invite", "POST", body))).status).toBe(200);
    expect(browser.cookie).toBe("");
    expect((await invite(request("invite", "POST", body))).status).toBe(429);
    const code = JSON.parse(String(transport.mock.calls[0][1]!.body)).text.match(/\d{6}/)[0];
    const input = { ...body, code };
    expect((await invite(request("invite", "POST", input))).status).toBe(200);
    expect(browser.cookie).toHaveLength(43);
    expect((await invite(request("invite", "POST", input))).status).toBe(400);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("expires a login challenge and exhausts the attempt budget", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("RESEND_FROM_ADDRESS", "sender@example.test");
    const mail = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ id: "accepted" }));
    const body = { email: id() + "@example.test", consent: true };
    await invite(request("invite", "POST", body));
    const code = JSON.parse(String(mail.mock.calls[0][1]!.body)).text.match(/\d{6}/)[0];
    for (let i = 0; i < 5; i++) {
      const wrong = code === "000000" ? "000001" : "000000";
      expect((await invite(request("invite", "POST", { ...body, code: wrong }))).status).toBe(400);
    }
    expect((await invite(request("invite", "POST", { ...body, code }))).status).toBe(400);
    const other = { ...body, email: id() + "@example.test" };
    await invite(request("invite", "POST", other));
    const otherCode = JSON.parse(String(mail.mock.calls[1][1]!.body)).text.match(/\d{6}/)[0];
    vi.useFakeTimers();
    vi.advanceTimersByTime(601000);
    expect((await invite(request("invite", "POST", { ...other, code: otherCode }))).status).toBe(400);
    expect(browser.cookie).toBe("");
  });

  it("isolates browser and WeChat sessions and invalidates both on logout-all", async () => {
    const { user, cookie } = login();
    const token = createBearerSession(user);
    expect(verifyBearerSession(cookie)).toBeNull();
    expect(verifyBearerSession(token)?.id).toBe(user);
    browser.cookie = token;
    expect((await state(request("state"))).status).toBe(401);
    browser.cookie = cookie;
    expect((await account.POST(request("account", "POST", { action: "logoutAll" }))).status).toBe(200);
    expect(verifyBearerSession(token)).toBeNull();
    browser.cookie = cookie;
    expect((await state(request("state"))).status).toBe(401);
  });

  it("keeps the same version on a repeated confirmation and rejects stale edits", async () => {
    login();
    const file = await resume();
    const edited = { resumeId: file.id, versionId: file.version, parsed: { summary: "Revised work history" } };
    const first = await (await confirm(request("resume/confirm", "POST", edited))).json();
    expect(first.versionId).not.toBe(file.version);
    const same = await (await confirm(request("resume/confirm", "POST", edited))).json();
    expect(same).toMatchObject({ versionId: first.versionId, unchanged: true });
    expect((await confirm(request("resume/confirm", "POST", { ...edited, parsed: { summary: "Old tab" } }))).status).toBe(409);
    expect(one("SELECT COUNT(*) n FROM resume_versions WHERE resumeId=?", file.id)?.n).toBe(3);
  });

  it("rejects expired browser and mini-program sessions", async () => {
    const { user } = login();
    const token = createBearerSession(user);
    vi.useFakeTimers();
    vi.advanceTimersByTime(7 * 86400_000 + 1);
    expect(verifyBearerSession(token)).toBeNull();
    expect((await board.GET(request("opportunities"))).status).toBe(401);
  });

  it("binds WeChat once, denies web-only routes and revokes on disconnect", async () => {
    vi.stubEnv("WECHAT_MINIAPP_APP_ID", "fixture");
    vi.stubEnv("WECHAT_MINIAPP_APP_SECRET", "fixture");
    const { user } = login();
    const binding = await bindCode(request("miniapp/binding", "POST", {}, "bind"));
    const payload = { bindingToken: createMiniappBindingToken(id()), code: (await binding.json()).code };
    const linked = await bind(request("miniapp/session", "PUT", payload));
    expect(linked.status).toBe(200);
    expect((await bind(request("miniapp/session", "PUT", payload))).status).toBe(409);
    const token = (await linked.json()).token;
    expect(verifyBearerSession(token)?.id).toBe(user);
    browser.bearer = token;
    expect((await board.GET(request("opportunities"))).status).toBe(200);
    expect((await account.GET(request("account?export=json"))).status).toBe(403);
    expect((await billing(request("billing"))).status).toBe(403);
    expect((await send(request("applications/process", "POST", { id: "queued", confirmed: true }))).status).toBe(403);
    expect((await manual(request("applications/manual", "POST", { confirmed: true }))).status).toBe(403);
    expect((await changeTask(request("applications", "PATCH", {}))).status).toBe(403);
    browser.bearer = "";
    expect((await account.POST(request("account", "POST", { action: "unbind" }))).status).toBe(200);
    expect(verifyBearerSession(token)).toBeNull();
  });

  it("isolates two boards, rejects stale revisions and preserves stage history", async () => {
    const first = login();
    const entry = { title: "Product manager", company: "Fixture", notes: "confidential" };
    const { id: item } = await (await board.POST(request("opportunities", "POST", entry))).json();
    const body = { ...entry, id: item, stage: "interview", revision: 1 };
    const url = "opportunities?id=" + item;
    login();
    expect((await board.GET(request(url))).status).toBe(404);
    expect((await board.PATCH(request("opportunities", "PATCH", body))).status).toBe(409);
    expect((await board.DELETE(request("opportunities", "DELETE", body))).status).toBe(409);
    expect(await (await account.GET(request("account?export=json"))).text()).not.toContain("confidential");
    browser.cookie = first.cookie;
    expect((await board.PATCH(request("opportunities", "PATCH", body))).status).toBe(200);
    expect((await board.PATCH(request("opportunities", "PATCH", body))).status).toBe(409);
    const detail = await (await board.GET(request(url))).json();
    expect(detail.item.revision).toBe(2);
    expect(detail.events.map((v: { stage: string }) => v.stage)).toEqual(["saved", "interview"]);
    expect((await board.DELETE(request("opportunities", "DELETE", detail.item))).status).toBe(200);
    expect(one("SELECT id FROM opportunity_events WHERE opportunityId=?", item)).toBeUndefined();
  });

  it("moves a board between accounts without copying credentials or overwriting edited entries", async () => {
    const original = login();
    const body = { title: "Designer", company: "Studio", notes: "original note", stage: "interview" };
    const created = await board.POST(request("opportunities", "POST", body));
    const sourceId = (await created.json()).id;
    const archive = await (await backup.GET(request("opportunities/backup"))).json();
    expect(archive.items).toHaveLength(1);
    expect(JSON.stringify(archive)).not.toContain(original.user);
    expect(JSON.stringify(archive)).not.toContain(original.cookie);
    const owner = login();
    const importBoard = () => backup.POST(request("opportunities/backup", "POST", archive));
    expect(await (await importBoard()).json()).toEqual({ added: 1, skipped: 0 });
    const item = one("SELECT * FROM opportunities WHERE userId=?", owner.user);
    expect(item.id).not.toBe(sourceId);
    expect(item.notes).toBe("original note");
    expect(item.jobId).toBeNull();
    await board.PATCH(request("opportunities", "PATCH", { ...item, notes: "new note", stage: "offer" }));
    expect(await (await importBoard()).json()).toEqual({ added: 0, skipped: 1 });
    const exported = await (await backup.GET(request("opportunities/backup"))).json();
    expect(exported.items[0]).toMatchObject({ id: sourceId, notes: "new note", stage: "offer" });
    expect(exported.items[0].events).toHaveLength(2);
    expect(one("SELECT COUNT(*) n FROM application_tasks WHERE userId=?", owner.user)?.n).toBe(0);
  });

  it("rejects duplicate identifiers or invalid backup content atomically", async () => {
    login();
    const item = { id: id(), jobId: null, revision: 1, title: "Designer", company: "Studio",
      createdAt: now(), updatedAt: now(), events: [] };
    for (const items of [[item, item], [item, { ...item, id: id(), url: "file:///private" }]]) {
      const response = await backup.POST(request("opportunities/backup", "POST", { version: 1, items }));
      expect(response.status).toBe(400);
    }
    expect((await (await board.GET(request("opportunities"))).json()).items).toHaveLength(0);
  });

  it("downloads only owned files, switches resumes, and protects referenced attachments", async () => {
    const first = login();
    const a = await resume();
    const b = await resume();
    const list = async () => (await (await library.GET(request("resumes"))).json()).files;
    const [current, previous] = await list();
    expect(current.id).toBe(b.id);
    const payload = { ...previous, currentId: current.id };
    login();
    expect((await library.GET(request("resumes?download=" + a.id))).status).toBe(404);
    expect((await library.PATCH(request("resumes", "PATCH", payload))).status).toBe(409);
    browser.cookie = first.cookie;
    const file = await library.GET(request("resumes?download=" + a.id));
    expect(file.headers.get("Content-Disposition")).toContain("attachment");
    expect(await file.text()).toContain("analytics dashboard");
    expect((await library.PATCH(request("resumes", "PATCH", payload))).status).toBe(200);
    const [active, other] = await list();
    expect(active.id).toBe(a.id);
    run("INSERT INTO application_tasks(id,userId,resumeVersionId,status) VALUES(?,?,?,'SUCCESS')", id(), first.user, a.version);
    expect((await library.DELETE(request("resumes", "DELETE", { ...active, currentId: a.id }))).status).toBe(409);
    expect((await library.DELETE(request("resumes", "DELETE", { ...other, currentId: a.id }))).status).toBe(200);
    expect(existsSync(join(process.env.JOBPILOT_UPLOAD_DIR!, b.id))).toBe(false);
    expect((await list()).length).toBe(1);
  });

  it("blocks a mismatched attachment and a larger-than-allowed upload before persistence", async () => {
    const { user } = login();
    const form = new FormData();
    form.set("file", new File(["This file is plain text and cannot be a PDF"], "resume.pdf", {type: "application/pdf"}));
    const invalid = await upload(new Request("https://local.invalid/api/resume", { method: "POST", body: form }));
    expect(invalid.status).toBe(400);
    const oversized = await upload(new Request("https://local.invalid/api/resume", {
      method: "POST", body: new Uint8Array(6 * 1024 * 1024),
    }));
    expect(oversized.status).toBe(413);
    expect(one("SELECT 1 FROM resumes WHERE userId=?", user)).toBeUndefined();
  });

  it("keeps raw attachments private, exports only owned records and removes them on deletion", async () => {
    const first = login();
    const file = await resume();
    const localPath = join(process.env.JOBPILOT_UPLOAD_DIR!, file.id);
    expect(existsSync(localPath)).toBe(true);
    const second = login();
    expect((await confirm(request("resume/confirm", "POST", { resumeId: file.id, versionId: file.version, parsed: { skills: ["SQL"] } }))).status).toBe(409);
    browser.cookie = first.cookie;
    const snapshot = await (await account.GET(request("account?export=json"))).json();
    expect(snapshot.resumes[0].filePath).toBeUndefined();
    expect(JSON.stringify(snapshot)).not.toContain(first.cookie);
    expect(snapshot.versions).toHaveLength(2);
    const removed = await account.DELETE(request("account", "DELETE", { email: first.email, confirm: "注销账户" }));
    expect(removed.status).toBe(200);
    expect(existsSync(localPath)).toBe(false);
    expect(one("SELECT id FROM users WHERE id=?", first.user)).toBeUndefined();
    expect(one("SELECT id FROM users WHERE id=?", second.user)?.id).toBe(second.user);
    expect(one("SELECT id FROM resume_versions WHERE resumeId=?", file.id)).toBeUndefined();
  });

  it("enforces preparation entitlements without trusting client flags", async () => {
    const { user } = login();
    await resume();
    vi.stubEnv("JOBPILOT_SALES", "1");
    const analyze = async () => (await insights(request("insights", "POST", {
      paid: true, description: "Build dashboards in Python and SQL. Docker required.",
    }))).json();
    const free = await analyze();
    expect(free.analysis.questions).toBeUndefined();
    expect(free.analysis.missing).toContain("Docker");
    const order = id();
    run("INSERT INTO orders(id,userId,amountFen,status,createdAt,validUntil,seller,appId,agreement) VALUES(?,?,100,'paid',?,?,'fixture','fixture','v1')",
      order, user, Date.now(), Date.now() + 60000);
    expect((await analyze()).analysis.questions.length).toBeGreaterThan(0);
    run("UPDATE orders SET status='closed' WHERE id=?", order);
    expect((await analyze()).analysis.questions).toBeUndefined();
  });

  it("recovers only abandoned sends and requires acknowledgment before a retry", async () => {
    const { user } = login();
    const old = id(), fresh = id();
    const file = await resume();
    for (const [task, stamp] of [[old, new Date(Date.now() - 660000).toISOString()], [fresh, now()]]) {
      run("INSERT INTO application_tasks(id,userId,adapter,status,resumeVersionId,manualRecipientEmail,processingStartedAt,updatedAt,jobId) VALUES(?,?,'email','PROCESSING',?,'jobs@example.test',?,?,'manual')",
        task, user, file.version, stamp, stamp);
    }
    expect(maintainRuntime()).toBe(1);
    expect(maintainRuntime()).toBe(0);
    expect(one("SELECT status FROM application_tasks WHERE id=?", fresh)?.status).toBe("PROCESSING");
    expect(one("SELECT status,errorCode FROM application_tasks WHERE id=?", old)).toMatchObject({ status: "NEEDS_USER", errorCode: "DELIVERY_UNKNOWN" });
    expect(one("SELECT count(*) n FROM application_history WHERE taskId=?", old)?.n).toBe(1);
    const retry = { id: old, action: "retry" };
    expect((await changeTask(request("applications", "PATCH", retry))).status).toBe(409);
    expect((await changeTask(request("applications", "PATCH", { ...retry, acknowledgedUnknown: true }))).status).toBe(200);
    expect((await send(request("applications/process", "POST", { id: old }))).status).toBe(400);
  });
});

it("invalidates mobile credentials across application changes and disabled integrations", () => {
  const { user } = login();
  const openid = id();
  const credential = createBearerSession(user);
  const binding = createMiniappBindingToken(openid);
  expect(verifyMiniappBindingToken(binding)).toBe(openid);
  vi.stubEnv("WECHAT_MINIAPP_APP_SECRET", "");
  expect(verifyBearerSession(credential)).toBeNull();
  vi.stubEnv("WECHAT_MINIAPP_APP_SECRET", "fixture");
  vi.stubEnv("WECHAT_MINIAPP_APP_ID", "different-app");
  expect(verifyBearerSession(credential)).toBeNull();
  expect(verifyMiniappBindingToken(binding)).toBeNull();
});

it("bounds per-channel session growth and rotates the previous browser cookie", async () => {
  const { user, cookie } = login();
  const replacement = sessionCookie(user, cookie);
  expect((await state(request("state"))).status).toBe(401);
  browser.cookie = replacement.value;
  for (let index = 0; index < 30; index++) createBearerSession(user);
  expect((await (await account.GET(request("account"))).json()).sessions).toBe(21);
});

it("keeps private fields out of the mobile board list", async () => {
  login();
  await board.POST(request("opportunities", "POST", {
    title: "Developer", company: "Studio", city: "广州", notes: "Private notes", salary: "Private salary", description: "Private body",
  }));
  const data = await (await board.GET(request("opportunities?view=summary"))).json();
  expect(data.items[0]).toMatchObject({ title: "Developer", city: "广州" });
  expect(JSON.stringify(data)).not.toContain("Private");
});
