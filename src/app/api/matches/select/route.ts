import { catalogSettings, freshnessCutoff } from "@/domain/job-catalog";
import { services } from "@/domain/controls";
import { MATCH_PAGE_SIZE, normalizeVisibleResultIds } from "@/domain/match-visibility";
import { authenticated } from "@/infrastructure/api";
import { all, one, run, transaction } from "@/infrastructure/db";

export const POST = authenticated(async (req, user) => {
  if (!services().catalog) return Response.json({ error: "本站未启用岗位匹配" }, { status: 403 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "请求内容无效" }, { status: 400 });
  }

  const resultId = typeof body?.id === "string" ? body.id.trim() : "";
  if (!resultId || !Array.isArray(body?.visibleIds) || body.visibleIds.length > MATCH_PAGE_SIZE)
    return Response.json({ error: "可见岗位范围无效，请刷新页面后重试" }, { status: 400 });

  return transaction(() => {
    const anchor = one<{ runId: string }>(
      `SELECT r.runId FROM match_results r JOIN match_runs m ON m.id=r.runId
       WHERE r.id=? AND m.userId=? AND m.consumedAt IS NULL
       AND m.id=(SELECT id FROM match_runs WHERE userId=m.userId ORDER BY createdAt DESC, rowid DESC LIMIT 1)
       AND m.resumeVersionId=(SELECT currentVersionId FROM resumes WHERE userId=m.userId ORDER BY updatedAt DESC,rowid DESC LIMIT 1)
       AND m.preferenceId=(SELECT id FROM preferences WHERE userId=m.userId ORDER BY updatedAt DESC,rowid DESC LIMIT 1)`,
      resultId,
      user.id,
    );
    if (!anchor) return Response.json({ error: "本轮结果已失效，请重新匹配" }, { status: 409 });

    const visibleIds = normalizeVisibleResultIds(body.visibleIds);
    if (!visibleIds.length || !visibleIds.includes(resultId))
      return Response.json({ error: "可见岗位范围无效，请刷新页面后重试" }, { status: 400 });
    const placeholders = visibleIds.map(() => "?").join(",");
    const at = new Date();
    const validIds = all<{ id: string }>(
      `SELECT r.id FROM match_results r JOIN jobs j ON j.id=r.jobId
       JOIN sources s ON s.id=j.sourceId AND s.sourceType='catalog_feed'
       JOIN catalog_sources cs ON cs.id=j.catalogSourceKey AND cs.enabled=1
       WHERE r.runId=? AND j.catalogState='active'
       AND NOT EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=j.id)
       AND j.lastSeenAt>=? AND (j.expiresAt IS NULL OR j.expiresAt>?)
       AND r.id IN (${placeholders})`,
      anchor.runId, freshnessCutoff(at, catalogSettings().staleAfterHours), at.toISOString(),
      ...visibleIds,
    );
    if (validIds.length !== visibleIds.length)
      return Response.json({ error: "部分岗位已变化，请刷新页面后重试" }, { status: 409 });

    if (typeof body.all === "boolean") {
      run(
        `UPDATE match_results SET selected=? WHERE runId=? AND NOT EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=match_results.jobId) AND id IN (${placeholders})`,
        body.all ? 1 : 0,
        anchor.runId,
        ...visibleIds,
      );
    } else if (body.clearAll === true) {
      run("UPDATE match_results SET selected=0 WHERE runId=?", anchor.runId);
    } else if (typeof body.selected === "boolean") {
      run("UPDATE match_results SET selected=? WHERE id=? AND runId=?", body.selected ? 1 : 0, resultId, anchor.runId);
    } else {
      return Response.json({ error: "缺少岗位选择状态" }, { status: 400 });
    }

    const count = one<{ count: number }>(
      "SELECT COUNT(*) count FROM match_results WHERE runId=? AND selected=1",
      anchor.runId,
    )?.count;
    return Response.json({ ok: true, selectedCount: Number(count || 0) });
  });
});
