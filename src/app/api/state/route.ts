import { json } from "@/infrastructure/api";
import { applicationChannel, services } from "@/domain/controls";
import { confirmationId } from "@/application/confirmation";
import { all, one } from "@/infrastructure/db";
import { requireUser } from "@/infrastructure/auth";
import { getEmailSender } from "@/infrastructure/email-auth";
import { getCatalogStatus } from "@/infrastructure/job-catalog";
import { catalogSettings, freshnessCutoff } from "@/domain/job-catalog";
import { MATCH_PAGE_SIZE, MATCH_RESULT_STORAGE_LIMIT } from "@/domain/match-visibility";

function parseStoredJson(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function requestedMatchLimit(request: Request) {
  try {
    const value = new URL(request.url).searchParams.get("matchLimit");
    return value === String(MATCH_RESULT_STORAGE_LIMIT)
      ? MATCH_RESULT_STORAGE_LIMIT
      : MATCH_PAGE_SIZE;
  } catch {
    return MATCH_PAGE_SIZE;
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const view = params.get("view");
    const features = services();
    const matchLimit = requestedMatchLimit(request);
    if (view === "preferences") return json({ preference: one(
      "SELECT rawText,city,jobType,industry,workMode FROM preferences WHERE userId=? ORDER BY updatedAt DESC,rowid DESC LIMIT 1",
      user.id) ?? null });
    if (view === "home" || view === "overview") {
      const resume = one<{ confirmed: number; fileName: string }>(
        "SELECT confirmed,fileName FROM resumes WHERE userId=? ORDER BY updatedAt DESC,rowid DESC LIMIT 1", user.id);
      const preference = one(
        "SELECT substr(rawText,1,120) rawText FROM preferences WHERE userId=? ORDER BY updatedAt DESC,rowid DESC LIMIT 1", user.id);
      const counts = one(
        `SELECT COUNT(*) total, COUNT(*) FILTER (WHERE status IN ('WAITING','NEEDS_USER','FAILED')) waiting
         FROM application_tasks WHERE userId=?`, user.id);
      return json({
        overview: true, user: { email: user.email }, services: features, tasks: [],
        taskCount: counts?.total ?? 0, waitingCount: counts?.waiting ?? 0,
        resume: resume ? { fileName: view === "overview" ? resume.fileName : undefined, confirmed: !!resume.confirmed } : null,
        preference: view === "overview" ? preference ?? null : !!preference,
      });
    }
    const catalogCutoff = freshnessCutoff(new Date(), catalogSettings().staleAfterHours);
    const catalogNow = new Date().toISOString();
    const resume = one<any>(
      "SELECT id,fileName,fileType,confirmed,currentVersionId,createdAt,updatedAt FROM resumes WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1",
      user.id,
    );
    if (resume) {
      resume.confirmed = !!resume.confirmed;
      if (!["matches", "detail", "applications"].includes(view || "")) resume.versions = all(
        "SELECT * FROM resume_versions WHERE resumeId=? ORDER BY createdAt DESC, rowid DESC LIMIT 1",
        resume.id,
      );
    }
    if (view === "resume") return json({ resume: resume ?? null, services: features });
    const preference = one<{ id: string }>(
      "SELECT * FROM preferences WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1",
      user.id,
    );
    const run = features.catalog ? one<any>(
      "SELECT * FROM match_runs WHERE userId=? ORDER BY createdAt DESC, rowid DESC LIMIT 1",
      user.id,
    ) : null;
    if (run) {
      run.results = run.consumedAt || (run.resumeVersionId && run.resumeVersionId !== resume?.currentVersionId) || (run.preferenceId && run.preferenceId !== preference?.id)
        ? []
        : all<any>(
            `SELECT r.*,j.catalogSourceKey,j.title,j.company,j.city,j.education,j.graduationYear,j.workMode,j.industry,j.description,j.applicationType,j.applicationUrl,j.applicationEmail,j.sourceEvidenceJson,j.sourceVerifiedAt,j.publishedAt,j.expiresAt,j.firstSeenAt,j.lastSeenAt,s.name sourceName,s.url sourceUrl,s.sourceType,s.verified sourceVerified FROM match_results r JOIN jobs j ON j.id=r.jobId JOIN sources s ON s.id=j.sourceId WHERE r.runId=? AND s.sourceType='catalog_feed' AND j.catalogState='active' AND NOT EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=j.id) AND EXISTS (SELECT 1 FROM catalog_sources cs WHERE cs.id=j.catalogSourceKey AND cs.enabled=1) AND j.lastSeenAt>=? AND (j.expiresAt IS NULL OR j.expiresAt>?) ORDER BY r.score DESC LIMIT ?`,
            run.id,
            catalogCutoff,
            catalogNow,
            matchLimit,
          ).map(row => applicationChannel(row)).map((r) => ({
            id: r.id, jobId: r.jobId, runId: r.runId, score: r.score,
            reasonsJson: r.reasonsJson, mismatchJson: r.mismatchJson, unknownJson: r.unknownJson, risksJson: r.risksJson,
            confirmationId: confirmationId(r),
            eligible: !!r.eligible,
            selected: !!r.selected,
            job: {
              title: r.title,
              company: r.company,
              city: r.city,
              education: r.education,
              graduationYear: r.graduationYear,
              workMode: r.workMode,
              industry: r.industry,
              description: r.description,
              applicationType: r.applicationType,
              applicationUrl: r.applicationUrl,
              applicationEmail: r.applicationEmail,
              publishedAt: r.publishedAt || null,
              expiresAt: r.expiresAt || null,
              firstSeenAt: r.firstSeenAt || null,
              lastSeenAt: r.lastSeenAt || null,
              source: {
                name: r.sourceName,
                url: r.sourceUrl,
                verified: !!r.sourceVerified,
              },
              sourceEvidence: parseStoredJson(r.sourceEvidenceJson),
              sourceVerifiedAt: r.sourceVerifiedAt || null,
            },
          }));
    }
    if (view === "detail") {
      const result = run?.results.find((r: { id: string }) => r.id === params.get("id"));
      return json({ run: { results: result ? [result] : [] } });
    }
    if (view === "matches" || view === "applications") {
      const compact = run ? {
        resumeVersionId: run.resumeVersionId,
        results: run.results.map(({ id, selected, confirmationId, job }: any) => ({
          id, selected, confirmationId, job: {
            title: job.title, city: job.city, company: job.company, applicationEmail: job.applicationEmail,
            applicationType: job.applicationType, source: { verified: job.source.verified },
          },
        })),
      } : null;
      if (view === "matches") {
        const catalog = features.catalog ? getCatalogStatus() : null;
        return json({ run: compact, catalog: catalog ? {
          freshJobCount: catalog.freshJobCount, lastRefreshAt: catalog.lastRefreshAt,
        } : null });
      }
      const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(params.get("page")) || 1)));
      const size = 30;
      const tasks = all(
        `SELECT t.id,CASE WHEN t.adapter='mock' THEN 'SIMULATION' ELSE t.status END status,t.errorSummary,COALESCE(t.reviewedTitle,j.title) jobTitle,
         COALESCE(t.reviewedCompany,j.company) company
         FROM application_tasks t JOIN jobs j ON j.id=t.jobId
         WHERE t.userId=? ORDER BY t.updatedAt DESC,t.rowid DESC LIMIT ? OFFSET ?`,
        user.id, size + 1, (page - 1) * size,
      );
      return json({ run: compact, resume: resume ?? null, tasks: tasks.slice(0, size), hasMore: tasks.length > size, page });
    }
    const histories = new Map<string, unknown[]>();
    for (const entry of all<{ taskId: string }>(
      "SELECT h.* FROM application_history h JOIN application_tasks t ON t.id=h.taskId WHERE t.userId=? ORDER BY h.createdAt,h.rowid",
      user.id,
    )) {
      const entries = histories.get(entry.taskId) ?? [];
      entries.push(entry);
      histories.set(entry.taskId, entries);
    }
    const tasks = all<any>(
      `SELECT t.id,t.status,t.jobId,t.createdAt,t.updatedAt,t.submittedAt,t.attempts,t.adapter,t.errorCode,t.errorSummary,
       t.recipientEmail,t.manualRecipientEmail,t.providerReference,t.resumeVersionId,res.fileName resumeName,
       COALESCE(t.reviewedTitle,j.title) jobTitle,COALESCE(t.reviewedCompany,j.company) company,
       CASE WHEN EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=j.id) THEN NULL ELSE j.applicationUrl END applicationUrl,CASE WHEN t.adapter='manual' THEN 'official_apply' ELSE j.applicationType END applicationType,COALESCE(t.sourceEvidenceJson,j.sourceEvidenceJson) evidenceJson,j.sourceVerifiedAt,s.verified sourceVerified
       FROM application_tasks t
       JOIN jobs j ON j.id=t.jobId
       LEFT JOIN sources s ON s.id=j.sourceId
       LEFT JOIN resume_versions v ON v.id=t.resumeVersionId
       LEFT JOIN resumes res ON res.id=v.resumeId AND res.userId=t.userId
       WHERE t.userId=? ORDER BY t.updatedAt DESC`,
      user.id,
    ).map(({ evidenceJson, ...t }) => ({
      ...t,
      applicationUrl: features.catalog ? t.applicationUrl : null,
      sourceVerified: !!t.sourceVerified,
      sourceEvidence: parseStoredJson(evidenceJson),
      sourceVerifiedAt: t.sourceVerifiedAt || null,
      history: histories.get(t.id) ?? [],
    }));
    const authProvider = one<{ value: string }>(
      "SELECT value FROM user_settings WHERE userId=? AND key='authProvider'",
      user.id,
    )?.value;
    const sender = features.delivery ? getEmailSender(user) : { config: null, error: "本站未启用邮件投递" };
    return Response.json({
      user,
      resume,
      preference,
      run,
      tasks,
      loginProvider: authProvider === "google" ? "google" : "email",
      emailSender: {
        kind: sender.config?.kind || "unavailable",
        ready: !!sender.config,
        error: sender.config ? null : sender.error || "发信服务暂不可用",
      },
      services: features,
      catalog: features.catalog ? { ...getCatalogStatus(), lastError: null } : { configured: false, freshJobCount: 0 },
      operatorAccess: user.role === "owner" && user.email === process.env.JOBPILOT_OWNER_EMAIL?.trim().toLowerCase(),
      wechatConfigured: !!(process.env.WECHAT_MINIAPP_APP_ID && process.env.WECHAT_MINIAPP_APP_SECRET),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED")
      return Response.json({ error: "请先登录" }, { status: 401 });
    return Response.json({ error: "暂时无法读取数据，请稍后重试" }, { status: 503 });
  }
}
