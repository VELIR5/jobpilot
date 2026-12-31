import { unlink } from "node:fs/promises";
import path from "node:path";
import { all, now, one, run, transaction } from "./db";
import { privateDigest } from "./limits";
import type { Account } from "./auth";

export function exportAccount(user: Account) {
  return transaction(() => ({
    exportedAt: now(), user,
    preferences: all("SELECT * FROM preferences WHERE userId=?", user.id),
    resumes: all("SELECT id,fileName,fileType,confirmed,currentVersionId,createdAt,updatedAt FROM resumes WHERE userId=?", user.id),
    versions: all("SELECT v.* FROM resume_versions v JOIN resumes r ON r.id=v.resumeId WHERE r.userId=?", user.id),
    matches: all("SELECT * FROM match_runs WHERE userId=?", user.id),
    results: all(`SELECT r.*,j.company,j.title,j.city,j.applicationUrl FROM match_results r
      JOIN match_runs m ON r.runId=m.id JOIN jobs j ON j.id=r.jobId WHERE m.userId=?`, user.id),
    reports: all("SELECT title,company,reason,createdAt,handledAt,decision FROM job_reports WHERE userId=?", user.id),
    opportunities: all("SELECT * FROM opportunities WHERE userId=?", user.id),
    stages: all("SELECT e.* FROM opportunity_events e JOIN opportunities o ON o.id=e.opportunityId WHERE o.userId=?", user.id),
    applications: all(`SELECT t.id,t.resumeVersionId,t.status,t.createdAt,t.submittedAt,t.updatedAt,t.adapter,
      t.recipientEmail,t.manualRecipientEmail,t.errorSummary,j.title,j.company FROM application_tasks t
      JOIN jobs j ON j.id=t.jobId WHERE t.userId=?`, user.id),
    events: all("SELECT h.* FROM application_history h JOIN application_tasks t ON t.id=h.taskId WHERE t.userId=?", user.id),
    orders: all("SELECT id,status,amountFen,createdAt,paidAt,validUntil,closedAt,agreement FROM orders WHERE userId=?", user.id),
    terms: one("SELECT value,updatedAt FROM user_settings WHERE userId=? AND key='termsAccepted'", user.id),
  }));
}

export function uploadRoot() {
  return path.resolve(/* turbopackIgnore: true */ process.env.JOBPILOT_UPLOAD_DIR || path.join(process.cwd(), "data", "uploads"));
}

export function ownedAttachment(file: { id: string; filePath: string }) {
  if (!/^[a-f0-9-]{36}$/i.test(file.id) || !file.filePath) return null;
  const expected = path.join(/* turbopackIgnore: true */ uploadRoot(), file.id);
  return path.resolve(/* turbopackIgnore: true */ file.filePath) === expected ? expected : null;
}

export async function drainCleanup() {
  for (const file of all<{ id: string }>("SELECT id FROM file_cleanup ORDER BY createdAt LIMIT 100")) {
    if (!/^[a-f0-9-]{36}$/i.test(file.id)) {
      run("UPDATE file_cleanup SET createdAt=? WHERE id=?", now(), file.id);
      continue;
    }
    try {
      await unlink(path.join(/* turbopackIgnore: true */ uploadRoot(), file.id));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
        // Rotate locked files to the back so one failed batch cannot block later removals.
        run("UPDATE file_cleanup SET createdAt=? WHERE id=?", now(), file.id);
        continue;
      }
    }
    run("DELETE FROM file_cleanup WHERE id=?", file.id);
  }
}

export function removeAccount(user: Account) {
  return transaction(() => {
    if (one("SELECT id FROM application_tasks WHERE userId=? AND status='PROCESSING'", user.id))
      return "有投递正在处理，请待处理完成后再注销。";
    if (one("SELECT id FROM orders WHERE userId=? AND status='pending' AND createdAt>?", user.id, Date.now() - 3600_000))
      return "还有待确认的支付订单，请在支付结果确认或一小时后重试。";
    const files = all<{ id: string; filePath: string }>("SELECT id,filePath FROM resumes WHERE userId=?", user.id);
    for (const file of files) {
      if (!ownedAttachment(file))
        return "存在旧版存储位置的简历，请联系运营方核对后处理。";
    }
    for (const file of files) run("INSERT OR IGNORE INTO file_cleanup VALUES(?,?)", file.id, now());
    const manual = all<{ id: string; sourceId: string }>(
      "SELECT j.id,j.sourceId FROM jobs j JOIN application_tasks t ON t.jobId=j.id WHERE t.userId=? AND j.applicationType='manual_email'", user.id);
    run("DELETE FROM application_history WHERE taskId IN (SELECT id FROM application_tasks WHERE userId=?)", user.id);
    run("DELETE FROM match_results WHERE runId IN (SELECT id FROM match_runs WHERE userId=?)", user.id);
    run("DELETE FROM resume_versions WHERE resumeId IN (SELECT id FROM resumes WHERE userId=?)", user.id);
    for (const table of ["application_tasks", "match_runs", "resumes", "preferences", "user_settings", "user_secrets", "miniapp_accounts"])
      run("DELETE FROM " + table + " WHERE userId=?", user.id);
    for (const item of manual) {
      run("DELETE FROM jobs WHERE id=? AND NOT EXISTS(SELECT 1 FROM application_tasks WHERE jobId=?)", item.id, item.id);
      run("DELETE FROM sources WHERE id=? AND NOT EXISTS(SELECT 1 FROM jobs WHERE sourceId=?)", item.sourceId, item.sourceId);
    }
    run("DELETE FROM login_challenges WHERE emailHash=?", privateDigest("login:" + user.email));
    run("DELETE FROM users WHERE id=?", user.id);
    return null;
  });
}
