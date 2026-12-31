import { allowedMailHost, services } from "@/domain/controls";
import { z } from "zod";
import { catalogSettings, freshnessCutoff } from "@/domain/job-catalog";
import { createHash } from "node:crypto";
import { buildApplicationEmail } from "@/domain/application-email";
import { getEmailSender, makeAdapter } from "@/infrastructure/email-auth";
import { id, now, one, run, transaction } from "@/infrastructure/db";
import { confirmationId } from "./confirmation";
import { ownedAttachment } from "@/infrastructure/privacy";

type User = { id: string; email: string; role: string };
type TaskStatus = (typeof import("@/domain/application").APPLICATION_STATUSES)[number];

export type ProcessApplicationResult = {
  ok: boolean;
  status: TaskStatus;
  error?: string;
  httpStatus?: number;
  alreadyHandled?: boolean;
};

function addHistory(taskId: string, status: TaskStatus, reason: string) {
  run("INSERT INTO application_history VALUES(?,?,?,?,?)", id(), taskId, status, reason, now());
}

function safeSummary(value: unknown, fallback: string) {
  const text = String(value || fallback).replace(/\s+/g, " ").trim();
  return (text || fallback).slice(0, 300);
}

function errorCode(summary: string) {
  if (/状态未知|超时/.test(summary)) return "DELIVERY_UNKNOWN";
  if (/Google|Gmail|授权|过期|401|invalid_grant/i.test(summary)) return "AUTH_REQUIRED";
  if (/429|额度|quota|limit|rate/i.test(summary)) return "RATE_LIMITED";
  if (/平台代发|Resend/i.test(summary)) return "PLATFORM_SEND_FAILED";
  return "SEND_FAILED";
}

function isEmail(value: string) {
  return z.string().max(254).email().safeParse(value).success;
}

function finishTask(
  userId: string,
  taskId: string,
  claim: string,
  status: "SUCCESS" | "FAILED",
  summary?: string,
  code?: string,
  receipt?: { reference?: string },
) {
  const reason = status === "SUCCESS" ? "邮件服务已接收投递请求" : safeSummary(summary, "投递失败");
  const submittedAt = status === "SUCCESS" ? now() : null;
  const finished = transaction(() => {
    const result = run(
      "UPDATE application_tasks SET status=?,errorCode=?,errorSummary=?,providerReference=COALESCE(?,providerReference),submittedAt=COALESCE(?,submittedAt),processingStartedAt=NULL,updatedAt=? WHERE id=? AND userId=? AND status='PROCESSING' AND processingStartedAt=?",
      status,
      status === "FAILED" ? code || "SEND_FAILED" : null,
      status === "FAILED" ? reason : null,
      receipt?.reference || null,
      submittedAt,
      now(),
      taskId,
      userId,
      claim,
    );
    if (!result.changes) return false;
    addHistory(taskId, status, reason);
    return true;
  });
  if (!finished) return { ok: false, status: "NEEDS_USER", httpStatus: 409,
    error: "任务已变化，发送状态未知，请核对记录" } satisfies ProcessApplicationResult;
  return { ok: status === "SUCCESS", status, error: status === "FAILED" ? reason : undefined } satisfies ProcessApplicationResult;
}

export async function processApplicationTask(user: User, taskId: string): Promise<ProcessApplicationResult> {
  if (!services().delivery)
    return { ok: false, status: "WAITING", error: "本站未启用邮件投递", httpStatus: 403 };
  const claimed = transaction(() => {
    const startedAt = now();
    const requestedLimit = Number(process.env.JOBPILOT_DAILY_EMAIL_LIMIT || 30);
    const daily = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 200) : 30;
    const recent = one<{ n: number }>(
      `SELECT COUNT(*) n FROM application_history h JOIN application_tasks t ON t.id=h.taskId
       WHERE t.userId=? AND h.status='PROCESSING' AND h.createdAt>=? AND t.adapter='email'`,
      user.id, new Date(Date.now() - 86400_000).toISOString(),
    );
    if (recent && recent.n >= daily) return "limited";
    const result = run(
      "UPDATE application_tasks SET status='PROCESSING',attempts=attempts+1,errorCode=NULL,errorSummary=NULL,processingStartedAt=?,updatedAt=? WHERE id=? AND userId=? AND status='WAITING'",
      startedAt,
      startedAt,
      taskId,
      user.id,
    );
    if (Number(result.changes) !== 1) return false;
    addHistory(taskId, "PROCESSING", "投递任务已认领");
    return startedAt;
  });

  if (!claimed || claimed === "limited") {
    const current = one<{ status: TaskStatus; errorSummary?: string }>(
      "SELECT status,errorSummary FROM application_tasks WHERE id=? AND userId=?",
      taskId,
      user.id,
    );
    if (!current) return { ok: false, status: "FAILED", error: "任务不存在", httpStatus: 404 };
    if (current.status === "WAITING" && claimed === "limited")
      return { ok: false, status: "WAITING", error: "已达到过去 24 小时的发送额度，任务已保留", httpStatus: 429 };
    if (current.status === "SUCCESS") return { ok: true, status: "SUCCESS", alreadyHandled: true };
    return {
      ok: false,
      status: current.status,
      error: current.errorSummary || (current.status === "PROCESSING" ? "任务已在处理中，请稍后刷新" : "当前任务状态不能发送"),
      httpStatus: 409,
      alreadyHandled: true,
    };
  }

  let dispatchStarted = false;
  try {
    const task = one<any>("SELECT * FROM application_tasks WHERE id=? AND userId=?", taskId, user.id);
    const job = task
      ? one<any>(
          "SELECT j.title,j.company,j.city,j.workMode,j.description,j.applicationUrl,j.applicationType,j.applicationEmail,j.sourceEvidenceJson,s.verified sourceVerified,s.sourceType,s.url sourceUrl,j.catalogSourceKey,EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=j.id) hidden,j.expiresAt,j.lastSeenAt,j.catalogState,EXISTS(SELECT 1 FROM catalog_sources cs WHERE cs.id=j.catalogSourceKey AND cs.enabled=1) sourceEnabled FROM jobs j JOIN sources s ON s.id=j.sourceId WHERE j.id=?",
          task.jobId,
        )
      : null;
    const resume = task
      ? one<any>(
          "SELECT v.parsedJson,r.id,r.filePath,r.fileName FROM resume_versions v JOIN resumes r ON r.id=v.resumeId WHERE v.id=? AND r.userId=?",
          task.resumeVersionId,
          user.id,
        )
      : null;

    if (!task || !job || !resume?.filePath || !resume?.fileName)
      return finishTask(user.id, taskId, claimed, "FAILED", "任务关联的岗位或简历版本已不可用", "TASK_DATA_MISSING");
    const attachment = ownedAttachment(resume);
    if (!attachment)
      return finishTask(user.id, taskId, claimed, "FAILED", "简历附件位置已变更，请重新上传并核对", "TASK_DATA_MISSING");
    const manualRecipient = String(task.manualRecipientEmail || "").trim().toLowerCase();
    const userConfirmedRecipient = isEmail(manualRecipient);
    if (!userConfirmedRecipient && job.sourceType === "catalog_feed") {
      const at = new Date();
      if (!services().catalog || (job.catalogSourceKey?.startsWith("catalog-web-") && !allowedMailHost(job.sourceUrl)) || job.hidden || !job.sourceEnabled || job.catalogState !== "active" || !job.lastSeenAt ||
          job.lastSeenAt < freshnessCutoff(at, catalogSettings().staleAfterHours) ||
          (job.expiresAt && job.expiresAt <= at.toISOString()))
        return finishTask(user.id, taskId, claimed, "FAILED", "岗位已过期或来源已停用，已停止发送", "JOB_UNAVAILABLE");
      if (!task.recipientEmail || task.recipientEmail !== job.applicationEmail)
        return finishTask(user.id, taskId, claimed, "FAILED", "收件邮箱已变化或缺少确认记录，请重新核对", "RECIPIENT_CHANGED");
    }
    if (!userConfirmedRecipient && !job.sourceVerified)
      return finishTask(user.id, taskId, claimed, "FAILED", "职位来源尚未核验，已停止自动投递", "SOURCE_NOT_VERIFIED");

    let response: { ok: boolean; reference?: string; error?: string };
    if (userConfirmedRecipient || (job.applicationType === "verified_email" && job.applicationEmail)) {
      const recipient = userConfirmedRecipient ? manualRecipient : String(job.applicationEmail).trim().toLowerCase();
      if (!isEmail(recipient))
        return finishTask(user.id, taskId, claimed, "FAILED", "收件邮箱格式无效，请重新核对", "RECIPIENT_CHANGED");
      const sender = getEmailSender(user);
      if (!sender.config)
        return finishTask(user.id, taskId, claimed, "FAILED", sender.error || "真实邮件渠道暂不可用", "CHANNEL_UNAVAILABLE");

      let candidate: any = {};
      try {
        candidate = JSON.parse(resume.parsedJson);
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("Invalid data");
      } catch {
        return finishTask(user.id, taskId, claimed, "FAILED", "简历版本异常，请重新确认", "TASK_DATA_MISSING");
      }
      if (!userConfirmedRecipient && job.sourceType === "catalog_feed" &&
          (task.reviewedTitle !== job.title || task.reviewedCompany !== job.company))
        return finishTask(user.id, taskId, claimed, "FAILED", "公司或岗位已变化，请重新核对", "JOB_UNAVAILABLE");
      if (!userConfirmedRecipient && task.reviewedDigest &&
          task.reviewedDigest !== confirmationId({ ...job, id: task.jobId }))
        return finishTask(user.id, taskId, claimed, "FAILED", "岗位内容或申请入口已变化，请重新核对", "JOB_UNAVAILABLE");
      const mail = buildApplicationEmail(candidate, { title: job.title, company: job.company });
      const sourceEvidence =
        task.sourceEvidenceJson ||
        job.sourceEvidenceJson ||
        JSON.stringify({
          kind: userConfirmedRecipient ? "user_confirmed_recipient" : "missing_source_evidence",
          recordedAt: now(),
          publicSourceVerified: !!job.sourceVerified,
        });
      const recorded = transaction(() => {
        return run(
          "UPDATE application_tasks SET recipientEmail=?,messageSubject=?,messageBodyHash=?,sourceEvidenceJson=?,updatedAt=? WHERE id=? AND userId=? AND status='PROCESSING' AND processingStartedAt=?",
          recipient,
          mail.subject,
          createHash("sha256").update(mail.text).digest("hex"),
          sourceEvidence,
          now(),
          taskId,
          user.id,
          claimed,
        );
      });
      if (!recorded.changes) return { ok: false, status: "NEEDS_USER", error: "任务已变化，请刷新记录", httpStatus: 409 };
      const adapter = makeAdapter(sender.config);
      dispatchStarted = true;
      response = await adapter.send({
        to: recipient,
        subject: mail.subject,
        text: mail.text,
        resumePath: attachment,
        resumeName: resume.fileName,
        replyTo: user.email,
        fromName: candidate.name || undefined,
        bcc: sender.config.kind === "resend" ? user.email : undefined,
        idempotencyKey: task.id,
      });
    } else {
      return finishTask(user.id, taskId, claimed, "FAILED", "该岗位没有可直接投递的公开招聘邮箱", "CHANNEL_NOT_AUTOMATIC");
    }

    if (response.ok) return finishTask(user.id, taskId, claimed, "SUCCESS", undefined, undefined, { reference: response.reference });
    const summary = safeSummary(response.error, "投递失败");
    return finishTask(user.id, taskId, claimed, "FAILED", summary, errorCode(summary));
  } catch {
    if (dispatchStarted) return finishTask(user.id, taskId, claimed, "FAILED", "发送状态未知，请核对发件记录后再决定是否重试", "DELIVERY_UNKNOWN");
    return finishTask(user.id, taskId, claimed, "FAILED", "投递处理异常，请稍后重试", "TASK_PROCESSING_ERROR");
  }
}
