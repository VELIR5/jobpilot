import { z } from "zod";
import { id, now, one, run, transaction } from "@/infrastructure/db";
import { requireUser } from "@/infrastructure/auth";

const field = z.string().trim().max(256).optional();
const schema = z.object({
  resumeId: z.string().min(1).max(128),
  parsed: z.object({
    name: field, email: field, phone: field, city: field, education: field, school: field, major: field,
    graduationYear: z.number().int().min(1900).max(2200).optional(),
    skills: z.array(z.string().trim().max(120)).max(200).optional(),
    summary: z.string().trim().max(10000).optional(),
  }).refine((value) => Object.values(value).some((v) => Array.isArray(v) ? v.some(Boolean) : !!v)),
});

export async function POST(req: Request) {
  const user = await requireUser();
  const input = schema.safeParse(await req.json().catch(() => null));
  if (!input.success)
    return Response.json({ error: "请核对简历信息、毕业年份和字段长度后重试" }, { status: 400 });
  const { resumeId, parsed } = input.data;
  const missing = Object.entries(parsed).filter(([, v]) => !v || (Array.isArray(v) && !v.length)).map(([k]) => k);
  return transaction(() => {
    const latest = one<{ id: string }>("SELECT id FROM resumes WHERE userId=? ORDER BY updatedAt DESC, rowid DESC LIMIT 1", user.id);
    if (latest?.id !== resumeId)
      return Response.json({ error: "当前简历已变化，请刷新后重新核对" }, { status: 409 });
    const versionId = id();
    const timestamp = now();
    run("INSERT INTO resume_versions VALUES(?,?,?,?,?,?)", versionId, resumeId, JSON.stringify(parsed), JSON.stringify(missing), "user_confirmed", timestamp);
    run("UPDATE resumes SET confirmed=1,currentVersionId=?,updatedAt=? WHERE id=? AND userId=?", versionId, timestamp, resumeId, user.id);
    return Response.json({ ok: true, versionId });
  });
}
