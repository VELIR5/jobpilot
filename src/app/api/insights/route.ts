import { authenticated, json, problem } from "@/infrastructure/api";
import { one } from "@/infrastructure/db";
import { analyzePosting, prepareBrief } from "@/domain/insights";
import { getOpportunity } from "@/infrastructure/opportunities";
import { access } from "@/infrastructure/plans";
import { take, throttled } from "@/infrastructure/limits";

export const POST = authenticated(async (request, user) => {
  if (!take("insights:" + user.id, 40, 60_000)) return throttled();
  const input = await request.json().catch(() => null);
  const description = typeof input?.id === "string" ? getOpportunity(user.id, input.id)?.description :
    typeof input?.description === "string" ? input.description.trim() : "";
  if (!description || description.length < 20 || description.length > 16000)
    return problem("请提供 20 至 16000 字的职位描述", 400);
  const resume = one<{ parsedJson: string | null }>(
    `SELECT v.parsedJson FROM resumes r LEFT JOIN resume_versions v ON v.id=r.currentVersionId AND v.resumeId=r.id
     WHERE r.userId=? ORDER BY r.updatedAt DESC,r.rowid DESC LIMIT 1`, user.id,
  );
  if (!resume?.parsedJson) return problem("请先确认简历，再分析岗位", 409);
  const parsed = JSON.parse(resume.parsedJson);
  const skills = Array.isArray(parsed.skills) ? parsed.skills.filter((s: unknown) => typeof s === "string").slice(0, 200) : [];
  const summary = String(parsed.summary || "").slice(0, 10000);
  const plan = access(user.id);
  return json({ analysis: plan.paid || plan.included ? prepareBrief(description, summary, skills) :
    analyzePosting(description, summary, skills), plan });
});
