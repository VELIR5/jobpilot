import { z } from "zod";
import { STAGES, type Stage } from "@/domain/opportunities";
import { authenticated, json, problem } from "@/infrastructure/api";
import { now, one, run, transaction } from "@/infrastructure/db";
import { addOpportunity, getOpportunity, history, listOpportunities, recordStage } from "@/infrastructure/opportunities";

const text = (max: number) => z.string().trim().max(max).default("");
const entry = z.object({
  title: z.string().trim().min(1).max(240), company: z.string().trim().min(1).max(240),
  city: text(120), description: text(16000), notes: text(4000), nextAction: text(240), salary: text(100),
  stage: z.enum(STAGES).default("saved"), dueDate: z.iso.date().nullable().default(null),
  url: text(2000).refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password;
    } catch { return false; }
  }),
});
const version = z.object({ id: z.string().uuid(), revision: z.number().int().positive() });
const create = z.union([z.object({ resultId: z.string().uuid() }), z.object({ taskId: z.string().uuid() }), entry]);
const conflict = () => problem("记录已变化，请刷新后重新操作", 409);

export const GET = authenticated((request, user) => {
  const itemId = new URL(request.url).searchParams.get("id");
  if (!itemId) return json({ items: listOpportunities(user.id) });
  const item = getOpportunity(user.id, itemId);
  return item ? json({ item, events: history(user.id, itemId) }) : problem("找不到这条记录", 404);
});

export const POST = authenticated(async (request, user) => {
  const input = create.safeParse(await request.json().catch(() => null));
  if (!input.success) return problem("请核对职位、公司、日期和链接格式", 400);
  const value = input.data;
  return transaction(() => {
    if (one<{ n: number }>("SELECT COUNT(*) n FROM opportunities WHERE userId=?", user.id)!.n >= 3000)
      return problem("已达到 3000 条记录上限，请先整理旧记录", 409);
    if ("taskId" in value || "resultId" in value) {
      const task = "taskId" in value;
      const job = task
        ? one(`SELECT j.*,t.status,t.reviewedTitle,t.reviewedCompany FROM application_tasks t JOIN jobs j ON j.id=t.jobId WHERE t.id=? AND t.userId=?`, value.taskId, user.id)
        : one(`SELECT j.* FROM match_results r JOIN match_runs m ON m.id=r.runId JOIN jobs j ON j.id=r.jobId
               WHERE r.id=? AND m.userId=?`, value.resultId, user.id);
      if (!job) return problem("未找到岗位", 404);
      const existing = one<{ id: string }>("SELECT id FROM opportunities WHERE userId=? AND jobId=?", user.id, job.id);
      if (existing) return json({ id: existing.id, existing: true });
      const stage: Stage = job.status === "SUCCESS" ? "applied" : "saved";
      const data = entry.parse({ title: job.reviewedTitle || job.title, company: job.reviewedCompany || job.company, city: job.city || "",
        url: /^https?:\/\//i.test(job.applicationUrl) ? job.applicationUrl : "", description: job.description || "", stage });
      return json({ id: addOpportunity(user.id, data, job.id) }, 201);
    }
    return json({ id: addOpportunity(user.id, value) }, 201);
  });
});

export const PATCH = authenticated(async (request, user) => {
  const input = version.extend(entry.shape).safeParse(await request.json().catch(() => null));
  if (!input.success) return problem("请核对职位、公司、日期和链接格式", 400);
  const v = input.data;
  return transaction(() => {
    const old = getOpportunity(user.id, v.id);
    if (!old || old.revision !== v.revision) return conflict();
    run(`UPDATE opportunities SET title=?,company=?,city=?,url=?,description=?,stage=?,salary=?,notes=?,
         nextAction=?,dueDate=?,updatedAt=?,revision=revision+1 WHERE id=? AND userId=?`,
      v.title, v.company, v.city, v.url, v.description, v.stage, v.salary, v.notes, v.nextAction,
      v.dueDate, now(), v.id, user.id);
    if (old.stage !== v.stage) recordStage(v.id, v.stage);
    return json({ ok: true, revision: v.revision + 1 });
  });
});

export const DELETE = authenticated(async (request, user) => {
  const input = version.safeParse(await request.json().catch(() => null));
  if (!input.success) return problem("缺少记录编号或版本", 400);
  const removed = run("DELETE FROM opportunities WHERE id=? AND userId=? AND revision=?", input.data.id, user.id, input.data.revision);
  return removed.changes ? json({ ok: true }) : conflict();
});
