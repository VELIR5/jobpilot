import { all, id, now, one, run, transaction } from "@/infrastructure/db";
import { matchJob } from "@/domain/matching";
import { requireUser } from "@/infrastructure/auth";
import { searchCatalogJobs } from "@/infrastructure/job-catalog";
import { MATCH_RESULT_STORAGE_LIMIT } from "@/domain/match-visibility";

export async function POST() {
  const user = await requireUser();
  const resume = one<any>("SELECT * FROM resumes WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1", user.id);
  const preference = one<any>("SELECT * FROM preferences WHERE userId=? AND confirmed=1 ORDER BY updatedAt DESC, rowid DESC LIMIT 1", user.id);
  if (!resume || !preference || !resume.currentVersionId) return Response.json({ error: "请先确认简历和求职需求" }, { status: 400 });
  const version = one<any>("SELECT * FROM resume_versions WHERE id=? AND resumeId=?", resume.currentVersionId, resume.id);
  if (!version?.parsedJson) return Response.json({ error: "简历版本不可用，请重新确认简历" }, { status: 409 });
  let candidate;
  try {
    candidate = JSON.parse(version.parsedJson);
    if (!candidate || typeof candidate !== "object" || (candidate.skills && !Array.isArray(candidate.skills)))
      throw new Error("invalid resume");
  } catch {
    return Response.json({ error: "简历信息无法读取，请重新上传并确认" }, { status: 409 });
  }
  const wantedCity = String(preference.city || "").trim();
  const priorUrls = all<{ sourceUrl: string }>(
    `SELECT DISTINCT s.url sourceUrl
     FROM match_runs mr
     JOIN match_results r ON r.runId=mr.id
     JOIN jobs j ON j.id=r.jobId
     JOIN sources s ON s.id=j.sourceId
    WHERE mr.userId=? AND s.sourceType='catalog_feed'`,
    user.id,
  ).map((item) => item.sourceUrl);
  const priorFingerprints = new Set(
    [
      ...all<{ jobFingerprint: string | null }>(
        `SELECT DISTINCT j.jobFingerprint
         FROM match_runs mr
         JOIN match_results r ON r.runId=mr.id
         JOIN jobs j ON j.id=r.jobId
         WHERE mr.userId=? AND j.jobFingerprint IS NOT NULL AND j.jobFingerprint<>''`,
        user.id,
      ),
      ...all<{ jobFingerprint: string | null }>(
        `SELECT DISTINCT j.jobFingerprint
         FROM application_tasks t
         JOIN jobs j ON j.id=t.jobId
         WHERE t.userId=? AND j.jobFingerprint IS NOT NULL AND j.jobFingerprint<>''`,
        user.id,
      ),
    ]
      .map((item) => item.jobFingerprint || "")
      .filter(Boolean),
  );
  const catalog = searchCatalogJobs({
    text: preference.rawText,
    city: wantedCity,
    candidate,
    excludeUrls: priorUrls,
    excludeFingerprints: [...priorFingerprints],
  });
  const scored = catalog.jobs
    .map((job) => ({ job, match: matchJob({ ...candidate, city: wantedCity }, preference, job) }))
    .sort((a, b) => b.match.score - a.match.score || a.job.id.localeCompare(b.job.id))
    .slice(0, MATCH_RESULT_STORAGE_LIMIT);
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
}
