import { services } from "@/domain/controls";
import { authenticated, json, problem } from "@/infrastructure/api";
import { all, one } from "@/infrastructure/db";
import { getCatalogStatus } from "@/infrastructure/job-catalog";
import { loginReady } from "@/infrastructure/login";
import { offer, operator } from "@/infrastructure/plans";

export const GET = authenticated((req, user) => {
  if (req.headers.has("authorization") || user.role !== "owner" ||
      user.email !== process.env.JOBPILOT_OWNER_EMAIL?.trim().toLowerCase()) return problem("无权查看运营状态", 403);
  const env = process.env;
  const info = operator();
  const status = getCatalogStatus();
  const checks = [
    { label: "登录密钥已配置", ok: (env.JOBPILOT_SESSION_SECRET?.length || 0) >= 32 },
    { label: "公开 HTTPS 地址已配置", ok: !!env.JOBPILOT_PUBLIC_URL?.startsWith("https://") },
    { label: "身份验证通道已配置", ok: loginReady() || !!(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET && env.JOBPILOT_PUBLIC_URL) },
    { label: "已登记运营与数据处理信息", ok: !!(info.name && info.email && info.region && info.details) },
    ...(services().catalog ? [
      { label: "有可供匹配的有效职位", ok: status.freshJobCount > 0 },
      { label: "上次岗位刷新成功", ok: status.lastStatus === "success" },
    ] : []),
    { label: "没有待清理附件", ok: !one("SELECT 1 FROM file_cleanup LIMIT 1") },
    { label: "没有超过十分钟的处理中任务", ok: !one("SELECT 1 FROM application_tasks WHERE status='PROCESSING' AND updatedAt<? LIMIT 1", new Date(Date.now() - 600000).toISOString()) },
    { label: "支付配置齐全或已关闭销售", ok: env.JOBPILOT_SALES !== "1" || !!offer() },
  ];
  return json({
    checks, release: env.JOBPILOT_RELEASE_SHA?.match(/^[a-f\d]{40}$/)?.[0]?.slice(0, 8) || "未标记版本",
    publicSignup: env.JOBPILOT_PUBLIC_SIGNUP === "1", selling: !!offer(),
    services: services(),
    reports: all(`SELECT jobId,title,company,url,reason,COUNT(*) count,MIN(createdAt) firstReport
      FROM job_reports WHERE handledAt IS NULL GROUP BY jobId,title,company,url,reason ORDER BY firstReport LIMIT 100`),
    hidden: all(`SELECT h.jobId,h.hiddenAt,j.title,j.company FROM hidden_jobs h LEFT JOIN jobs j ON j.id=h.jobId ORDER BY h.hiddenAt DESC`),
    sources: all("SELECT name,lastSuccessAt,lastItemCount,lastError IS NOT NULL failed FROM catalog_sources WHERE enabled=1 ORDER BY name LIMIT 100"),
    detachedPayments: one("SELECT COUNT(*) n FROM orders WHERE status='review'")?.n,
    pendingOrders: one("SELECT COUNT(*) n FROM orders WHERE status='pending' AND createdAt<?", Date.now() - 3600000)?.n,
    activePasses: one("SELECT COUNT(DISTINCT userId) n FROM orders WHERE status='paid' AND validUntil>?", Date.now())?.n,
  });
});
