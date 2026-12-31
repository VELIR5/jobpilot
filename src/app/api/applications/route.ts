import { applicationChannel, services } from "@/domain/controls";
import { confirmationId } from "@/application/confirmation";
import { submissionEligibility } from "@/domain/application";
import { MATCH_SELECTION_LIMIT } from "@/domain/match-visibility";
import { authenticated } from "@/infrastructure/api";
import { all, id, now, one, run, transaction } from "@/infrastructure/db";
import { catalogSettings, freshnessCutoff } from "@/domain/job-catalog";

function addHistory(taskId: string, status: string, reason: string) {
  run("INSERT INTO application_history VALUES(?,?,?,?,?)", id(), taskId, status, reason, now());
}

export const POST = authenticated(async (request, user) => {
  if (!services().catalog) return Response.json({ error: "本站未启用岗位匹配" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.confirmations) || !body.confirmations.length ||
      body.confirmations.length > MATCH_SELECTION_LIMIT || typeof body.resumeVersionId !== "string")
    return Response.json({ error: "请刷新页面并重新核对投递清单" }, { status: 400 });
  return transaction(() => createTasks(user, body));
});

function createTasks(user: { id: string }, body: { confirmations: string[]; resumeVersionId: string }) {
  const catalogCutoff = freshnessCutoff(new Date(), catalogSettings().staleAfterHours);
  const catalogNow = new Date().toISOString();
  const latest = one<any>(
    "SELECT id,consumedAt,resumeVersionId FROM match_runs WHERE userId=? ORDER BY createdAt DESC, rowid DESC LIMIT 1",
    user.id,
  );
  const resume = one<any>(
    "SELECT currentVersionId FROM resumes WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1",
    user.id,
  );
  if (!latest || !resume?.currentVersionId)
    return Response.json({ error: "没有可确认的已选职位" }, { status: 400 });
  if (body.resumeVersionId !== resume.currentVersionId || latest.resumeVersionId !== resume.currentVersionId)
    return Response.json({ error: "简历已更新，请重新匹配后再投递" }, { status: 409 });
  if (latest.consumedAt)
    return Response.json({ error: "本轮岗位已经完成确认，请刷新搜索下一批岗位" }, { status: 409 });

  if (one(`SELECT m.id FROM match_runs m WHERE m.id=? AND m.preferenceId IS NOT (
    SELECT id FROM preferences WHERE userId=? ORDER BY updatedAt DESC,rowid DESC LIMIT 1)`, latest.id, user.id))
    return Response.json({ error: "求职偏好已更新，请重新匹配" }, { status: 409 });

  const results = all<any>(
    `SELECT r.id,r.jobId,j.title,j.company,j.city,j.workMode,j.description,j.catalogSourceKey,s.url sourceUrl,j.applicationType,j.applicationEmail,j.applicationUrl,j.sourceEvidenceJson,s.verified sourceVerified
     FROM match_results r
     JOIN jobs j ON j.id=r.jobId
     JOIN sources s ON s.id=j.sourceId
     WHERE r.runId=?
       AND r.selected=1
       AND s.sourceType='catalog_feed'
       AND j.catalogState='active' AND NOT EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=j.id)
       AND EXISTS (SELECT 1 FROM catalog_sources cs WHERE cs.id=j.catalogSourceKey AND cs.enabled=1)
       AND j.lastSeenAt>=?
       AND (j.expiresAt IS NULL OR j.expiresAt>?)
       AND r.id IN (
         SELECT id FROM match_results WHERE runId=? ORDER BY score DESC LIMIT ?
       )
     ORDER BY r.score DESC`,
    latest.id,
    catalogCutoff,
    catalogNow,
    latest.id,
    MATCH_SELECTION_LIMIT,
  ).map(item => applicationChannel(item));
  if (!results.length)
    return Response.json({ error: "没有可确认的已选职位" }, { status: 400 });

  const confirmed = new Set(body.confirmations);
  if (confirmed.size !== body.confirmations.length || confirmed.size !== results.length ||
      results.some((item) => !confirmed.has(confirmationId(item))))
    return Response.json({ error: "岗位或收件渠道已变化，请重新核对清单" }, { status: 409 });

  const tasks = results.map((item) => {
    const gate =
      item.applicationType === "verified_email" && !item.applicationEmail
        ? { allowed: false, status: "NEEDS_USER", reason: "该岗位没有可直接投递的公开招聘邮箱" }
        : submissionEligibility({
            sourceVerified: !!item.sourceVerified,
            resumeConfirmed: true,
            applicationType: item.applicationType,
          });
    const key = `${user.id}:${item.jobId}:${resume.currentVersionId}:${item.applicationType}`;
    const reviewedDigest = confirmationId({ ...item, id: item.jobId });
    let task = one<any>(
      "SELECT id,status FROM application_tasks WHERE idempotencyKey=? AND userId=?",
      key,
      user.id,
    );
    if (task?.status === "CANCELLED") {
      run("UPDATE application_tasks SET status=?,recipientEmail=?,reviewedTitle=?,reviewedCompany=?,reviewedDigest=?,sourceEvidenceJson=?,updatedAt=? WHERE id=? AND userId=? AND status='CANCELLED'",
        gate.status, gate.status === "WAITING" ? item.applicationEmail : null, item.title, item.company, reviewedDigest, item.sourceEvidenceJson ?? null, now(), task.id, user.id);
      addHistory(task.id, gate.status, "用户重新确认已取消的岗位");
      task.status = gate.status;
    }
    if (!task) {
      const taskId = id();
      const time = now();
      run(
        "INSERT INTO application_tasks(id,jobId,resumeVersionId,idempotencyKey,status,adapter,errorCode,errorSummary,attempts,createdAt,updatedAt,userId,recipientEmail,sourceEvidenceJson,reviewedTitle,reviewedCompany,reviewedDigest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        taskId,
        item.jobId,
        resume.currentVersionId,
        key,
        gate.status,
        item.applicationType === "verified_email" && gate.status === "WAITING" ? "email" : "manual",
        null,
        null,
        0,
        time,
        time,
        user.id,
        gate.status === "WAITING" ? item.applicationEmail : null,
        item.sourceEvidenceJson ?? null,
        item.title, item.company, reviewedDigest,
      );
      addHistory(taskId, gate.status, gate.reason);
      task = { id: taskId, status: gate.status };
    }
    return task;
  });
  run(
    "UPDATE match_runs SET consumedAt=? WHERE id=? AND userId=? AND consumedAt IS NULL",
    now(),
    latest.id,
    user.id,
  );

  return Response.json({
    ok: true,
    count: tasks.length,
    taskIds: tasks.filter((task) => task.status === "WAITING").map((task) => task.id),
    statuses: tasks.map((task) => ({ id: task.id, status: task.status })),
  });
}

export const PATCH = authenticated(async (req, user) => {
  if (req.headers.has("authorization")) return Response.json({ error: "请在网页端管理发送任务" }, { status: 403 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "请求内容无效" }, { status: 400 });
  }
  const taskId = typeof body?.id === "string" ? body.id.trim() : "";
  const action = body?.action;
  if (!taskId || !["retry", "cancel", "manual", "completed", "reopen"].includes(action))
    return Response.json({ error: "不支持的任务操作" }, { status: 400 });

  const task = one<any>("SELECT * FROM application_tasks WHERE id=? AND userId=?", taskId, user.id);
  if (!task) return Response.json({ error: "任务不存在" }, { status: 404 });

  if (action === "completed" || action === "reopen") {
    const done = action === "completed";
    const before = done ? "NEEDS_USER" : "MANUAL_DONE";
    const after = done ? "MANUAL_DONE" : "NEEDS_USER";
    if (task.status !== before || task.adapter === "mock")
      return Response.json({ error: "任务状态已变化，请刷新后重试" }, { status: 409 });
    return transaction(() => {
      const result = run(
        "UPDATE application_tasks SET status=?,updatedAt=? WHERE id=? AND userId=? AND status=?",
        after, now(), taskId, user.id, before,
      );
      if (!result.changes) return Response.json({ error: "任务已在其他页面更改" }, { status: 409 });
      addHistory(taskId, after, done ? "用户记录已自行申请，本次标记未发送邮件" : "用户撤销手动申请标记");
      return Response.json({ ok: true, status: after });
    });
  }

  if (action === "retry") {
    if (!services().delivery) return Response.json({ error: "本站未启用邮件发送" }, { status: 403 });
    if (task.errorCode === "DELIVERY_UNKNOWN" && body.acknowledgedUnknown !== true)
      return Response.json({ error: "上次发送状态未知，请检查发件记录并确认后重试" }, { status: 409 });
    if (task.adapter !== "email" || !["FAILED", "NEEDS_USER"].includes(task.status))
      return Response.json({ error: "当前任务状态不能重试" }, { status: 409 });
    const job = one<any>(
      "SELECT j.applicationType,j.applicationEmail,s.verified sourceVerified FROM jobs j JOIN sources s ON s.id=j.sourceId WHERE j.id=?",
      task.jobId,
    );
    const version = one<any>(
      "SELECT v.id FROM resume_versions v JOIN resumes r ON r.id=v.resumeId WHERE v.id=? AND r.userId=?",
      task.resumeVersionId,
      user.id,
    );
    const manualRecipient = String(task.manualRecipientEmail || "").trim();
    const hasConfirmedManualRecipient = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(manualRecipient);
    const hasVerifiedPublicRecipient =
      !!job &&
      job.applicationType === "verified_email" &&
      !!job.applicationEmail &&
      !!job.sourceVerified;
    if (!version || (!hasConfirmedManualRecipient && !hasVerifiedPublicRecipient))
      return Response.json({ error: "无法重试：原投递简历或收件渠道已不可用" }, { status: 400 });

    const changed = transaction(() => {
      const result = run(
        "UPDATE application_tasks SET status='WAITING',errorCode=NULL,errorSummary=NULL,updatedAt=? WHERE id=? AND userId=? AND status=? AND errorCode IS ?",
        now(),
        taskId,
        user.id,
        task.status,
        task.errorCode ?? null,
      );
      if (!result.changes) return false;
      addHistory(taskId, "WAITING", "用户请求重试，任务已重新排队");
      return true;
    });
    if (!changed) return Response.json({ error: "任务状态已变化，请刷新" }, { status: 409 });
    return Response.json({ ok: true, status: "WAITING" });
  }

  const allowedStatuses = action === "cancel" ? ["WAITING"] : ["WAITING", "FAILED"];
  if (!allowedStatuses.includes(task.status))
    return Response.json({ error: "当前任务状态不能执行此操作" }, { status: 409 });
  const nextStatus = action === "cancel" ? "CANCELLED" : "NEEDS_USER";
  const changed = transaction(() => {
    const result = run(
      "UPDATE application_tasks SET status=?,updatedAt=? WHERE id=? AND userId=? AND status=?",
      nextStatus,
      now(),
      taskId,
      user.id,
      task.status,
    );
    if (!result.changes) return false;
    addHistory(taskId, nextStatus, action === "cancel" ? "用户取消任务" : "用户改为手动处理");
    return true;
  });
  if (!changed) return Response.json({ error: "任务状态已变化，请刷新" }, { status: 409 });
  return Response.json({ ok: true, status: nextStatus });
});
