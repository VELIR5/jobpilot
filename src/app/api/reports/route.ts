import { z } from "zod";
import { categories, services } from "@/domain/controls";
import { authenticated, json, problem } from "@/infrastructure/api";
import { id, now, one, run, transaction } from "@/infrastructure/db";
import { take, throttled } from "@/infrastructure/limits";

const report = z.object({ resultId: z.string().uuid(), reason: z.enum(categories) });
const decision = z.object({ jobId: z.string().min(1).max(128), action: z.enum(["hide", "restore", "dismiss"]) });

export const POST = authenticated(async (req, user) => {
  if (!services().catalog) return problem("职位服务未启用", 403);
  const input = report.safeParse(await req.json().catch(() => null));
  if (!input.success) return problem("请选择举报原因", 400);
  if (!take("report:" + user.id, 15, 3600_000)) return throttled(3600);
  return transaction(() => {
    const item = one<{ id: string; title: string; company: string; url: string }>(
      `SELECT j.id,j.title,j.company,s.url FROM match_results r JOIN match_runs m ON m.id=r.runId
       JOIN jobs j ON j.id=r.jobId JOIN sources s ON s.id=j.sourceId
       WHERE m.userId=? AND r.id=? AND s.sourceType='catalog_feed'`, user.id, input.data.resultId);
    if (!item) return problem("找不到该职位", 404);
    run(`INSERT OR IGNORE INTO job_reports(id,userId,jobId,title,company,url,reason,createdAt)
      VALUES(?,?,?,?,?,?,?,?)`, id(), user.id, item.id, item.title, item.company, item.url, input.data.reason, now());
    run("UPDATE match_results SET selected=0 WHERE id=?", input.data.resultId);
    return json({ ok: true });
  });
});

export const PATCH = authenticated(async (req, user) => {
  if (req.headers.has("authorization") || user.role !== "owner" || user.email !== process.env.JOBPILOT_OWNER_EMAIL?.trim().toLowerCase())
    return problem("无权处理举报", 403);
  const input = decision.safeParse(await req.json().catch(() => null));
  if (!input.success) return problem("处理请求无效", 400);
  const { jobId, action } = input.data;
  return transaction(() => {
    if (action === "restore") {
      const removed = run("DELETE FROM hidden_jobs WHERE jobId=?", jobId);
      if (!removed.changes) return problem("该职位未被暂停", 409);
    } else {
      if (!one("SELECT 1 FROM job_reports WHERE jobId=? AND handledAt IS NULL", jobId))
        return problem("该举报已处理", 409);
      if (action === "hide") {
        run("INSERT OR IGNORE INTO hidden_jobs(jobId,hiddenAt) VALUES(?,?)", jobId, now());
        run("UPDATE match_results SET selected=0 WHERE jobId=?", jobId);
      }
      run("UPDATE job_reports SET handledAt=?,decision=? WHERE jobId=? AND handledAt IS NULL", now(), action, jobId);
    }
    run("INSERT INTO moderation_events VALUES(?,?,?,?,?)", id(), jobId, user.id, action, now());
    return json({ ok: true });
  });
});
