import { readFile } from "node:fs/promises";
import { z } from "zod";
import { authenticated, json, problem } from "@/infrastructure/api";
import { all, now, one, run, transaction } from "@/infrastructure/db";
import { drainCleanup, ownedAttachment } from "@/infrastructure/privacy";

const selection = z.object({ id: z.string().uuid(), currentId: z.string().uuid(), updatedAt: z.iso.datetime() });
type Resume = { id: string; fileName: string; filePath: string; confirmed: number; updatedAt: string };

export const GET = authenticated(async (request, user) => {
  if (request.headers.has("authorization")) return problem("请在网页端管理原始附件", 403);
  const fileId = new URL(request.url).searchParams.get("download");
  if (fileId === null) {
    const files = all(`SELECT r.id,r.fileName,r.confirmed,r.updatedAt,r.createdAt,COUNT(t.id) AS referencesCount
      FROM resumes r LEFT JOIN resume_versions v ON v.resumeId=r.id
      LEFT JOIN application_tasks t ON t.resumeVersionId=v.id AND t.userId=r.userId
      WHERE r.userId=? GROUP BY r.id ORDER BY r.updatedAt DESC,r.rowid DESC`, user.id);
    return json({ files });
  }
  const file = one<Resume>("SELECT * FROM resumes WHERE id=? AND userId=?", fileId, user.id);
  const path = file && ownedAttachment(file);
  if (!file || !path) return problem("附件不可用", 404);
  const bytes = await readFile(/* turbopackIgnore: true */ path).catch(() => null);
  if (!bytes) return problem("原始文件已不可用，请重新上传", 404);
  const name = encodeURIComponent(file.fileName).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
  return new Response(new Uint8Array(bytes), { headers: {
    "Cache-Control": "private, no-store", "Content-Type": "application/octet-stream",
    "Content-Disposition": "attachment; filename*=UTF-8''" + name, "X-Content-Type-Options": "nosniff",
  } });
});

async function change(request: Request, userId: string, remove: boolean) {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "account")
    return problem("请在网页端管理简历", 403);
  const input = selection.safeParse(await request.json().catch(() => null));
  if (!input.success) return problem("请刷新简历列表", 400);
  const result = transaction(() => {
    const active = one<{ id: string; updatedAt: string }>("SELECT id,updatedAt FROM resumes WHERE userId=? ORDER BY updatedAt DESC,rowid DESC LIMIT 1", userId);
    const file = one<Resume>("SELECT * FROM resumes WHERE userId=? AND id=?", userId, input.data.id);
    if (!file || file.updatedAt !== input.data.updatedAt || active?.id !== input.data.currentId)
      return problem("简历已变化，请刷新列表后重试", 409);
    if (!remove) {
      if (!file.confirmed) return problem("请先确认简历信息", 409);
      const stamp = new Date(Math.max(Date.now(), Date.parse(active.updatedAt) + 1)).toISOString();
      run("UPDATE resumes SET updatedAt=? WHERE id=? AND userId=?", stamp, file.id, userId);
      return json({ ok: true });
    }
    if (one(`SELECT 1 FROM application_tasks t JOIN resume_versions v ON v.id=t.resumeVersionId
             WHERE v.resumeId=? LIMIT 1`, file.id))
      return problem("已有投递任务引用这份附件，请保留以便核对。", 409);
    if (!ownedAttachment(file)) return problem("旧版文件位置需要运营方核对", 409);
    run("INSERT OR IGNORE INTO file_cleanup VALUES(?,?)", file.id, now());
    run(`DELETE FROM match_results WHERE runId IN (SELECT m.id FROM match_runs m JOIN resume_versions v
      ON m.resumeVersionId=v.id WHERE m.userId=? AND v.resumeId=?)`, userId, file.id);
    run("DELETE FROM match_runs WHERE userId=? AND resumeVersionId IN (SELECT id FROM resume_versions WHERE resumeId=?)",
      userId, file.id);
    run("DELETE FROM resume_versions WHERE resumeId=?", file.id);
    run("DELETE FROM resumes WHERE id=? AND userId=?", file.id, userId);
    return json({ ok: true });
  });
  if (remove && result.ok) await drainCleanup().catch(() => console.error("File cleanup pending"));
  return result;
}

export const PATCH = authenticated((request, user) => change(request, user.id, false));
export const DELETE = authenticated((request, user) => change(request, user.id, true));
