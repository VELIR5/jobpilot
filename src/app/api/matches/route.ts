import { services } from "@/domain/controls";
import { all, id, now, one, run, transaction } from "@/infrastructure/db";
import { prepareMatcher } from "@/domain/matching";
import { authenticated } from "@/infrastructure/api";
import { searchCatalogJobs } from "@/infrastructure/job-catalog";
import { MATCH_RESULT_STORAGE_LIMIT } from "@/domain/match-visibility";

export const POST = authenticated(async (request, user) => {
  if (!services().catalog) return Response.json({ error: "本站未启用岗位匹配" }, { status: 403 });
  const includeSeen = new URL(request.url).searchParams.get("includeSeen") === "1";
  const resume = one<any>("SELECT * FROM resumes WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1", user.id);
  const preference = one<any>("SELECT * FROM preferences WHERE userId=? AND confirmed=1 ORDER BY updatedAt DESC, rowid DESC LIMIT 1", user.id);
  if (!resume || !preference || !resume.currentVersionId) return Response.json({ error: "请先确认简历和求职需求" }, { status: 400 });
  const version = one<any>("SELECT * FROM resume_versions WHERE id=? AND resumeId=?", resume.currentVersionId, resume.id);
  if (!version?.parsedJson) return Response.json({ error: "简历版本不可用，请重新确认简历" }, { status: 409 });
  let candidate;
  try {
    candidate = JSON.parse(version.parsedJson);
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate) || (candidate.skills && !Array.isArray(candidate.skills)))
      throw new Error("invalid resume");
  } catch {
    return Response.json({ error: "简历信息无法读取，请重新上传并确认" }, { status: 409 });
  }
  const wantedCity = String(preference.city || "").trim();
  const history = includeSeen ? [] : all<{ sourceUrl: string; jobFingerprint: string | null }>(
    `SELECT DISTINCT s.url sourceUrl,j.jobFingerprint
     FROM match_runs m JOIN match_results r ON r.runId=m.id
     JOIN jobs j ON j.id=r.jobId JOIN sources s ON s.id=j.sourceId
     WHERE m.userId=? AND s.sourceType='catalog_feed'`, user.id,
  );
  // One employer announcement can contain multiple distinct openings.
  const priorUrls = history.filter(item => !item.jobFingerprint).map(item => item.sourceUrl);
  const priorFingerprints = new Set<string>();
  for (const item of history) if (item.jobFingerprint) priorFingerprints.add(item.jobFingerprint);
  for (const item of all<{ jobFingerprint: string }>(
    `SELECT DISTINCT j.jobFingerprint FROM application_tasks t JOIN jobs j ON j.id=t.jobId
     WHERE t.userId=? AND t.status<>'CANCELLED' AND j.jobFingerprint IS NOT NULL AND j.jobFingerprint<>''`,
    user.id,
  )) priorFingerprints.add(item.jobFingerprint);
  const catalog = searchCatalogJobs({
    text: preference.rawText,
    city: wantedCity,
    candidate,
    excludeUrls: priorUrls,
    excludeFingerprints: [...priorFingerprints],
  });
  const score = prepareMatcher({ ...candidate, city: wantedCity }, preference);
  const scored = catalog.jobs
    .map((job) => ({ job, match: score(job) }))
    .sort((a, b) => b.match.score - a.match.score || a.job.id.localeCompare(b.job.id))
    .slice(0, MATCH_RESULT_STORAGE_LIMIT);
  if (!scored.length && one(
    `SELECT 1 FROM match_runs m JOIN match_results r ON r.runId=m.id
     WHERE m.id=(SELECT id FROM match_runs WHERE userId=? ORDER BY createdAt DESC,rowid DESC LIMIT 1)
     AND m.consumedAt IS NULL AND m.resumeVersionId=? AND m.preferenceId=? LIMIT 1`,
    user.id, resume.currentVersionId, preference.id,
  )) return Response.json({ ok: true, count: 0, preserved: true, warning: catalog.warning || "暂无新增岗位" });
  const runId = id();
  transaction(() => {
    run(
      "INSERT INTO match_runs(id,resumeVersionId,preferenceId,createdAt,userId,searchWarning,searchSource,catalogSnapshotAt) VALUES(?,?,?,?,?,?,?,?)",
      runId,
      resume.currentVersionId,
      preference.id,
      now(),
      user.id,
      catalog.warning || null,
      catalog.mode,
      catalog.fetchedAt,
    );
    for (const { job, match } of scored) {
      run("INSERT INTO match_results VALUES(?,?,?,?,?,?,?,?,?,?)", id(), runId, job.id, match.score, match.eligible ? 1 : 0, JSON.stringify(match.reasons), JSON.stringify(match.mismatch), JSON.stringify(match.unknown), JSON.stringify(match.risks), 0);
    }
  });
  return Response.json({
    ok: true,
    runId,
    count: scored.length,
    city: wantedCity,
    source: catalog.mode,
    warning: catalog.warning || null,
    catalog: catalog.catalog,
  });
});
