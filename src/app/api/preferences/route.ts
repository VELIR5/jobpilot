import { id, now, run } from "@/infrastructure/db";
import { z } from "zod";
import { requireUser } from "@/infrastructure/auth";

const field = z.string().trim().max(200).optional();
const schema = z.object({
  rawText: z.string().trim().min(5).max(5000),
  city: field, jobType: field, industry: field, workMode: field,
});

export async function POST(req: Request) {
  const user = await requireUser();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "请填写 5 至 5000 字的求职需求，其他各项不超过 200 字" }, { status: 400 });
  const timestamp = now();
  const p = { id: id(), ...parsed.data, confirmed: 1, createdAt: timestamp, updatedAt: timestamp };
  run(
    "INSERT INTO preferences(id,rawText,city,jobType,industry,workMode,confirmed,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?,?,?,?,?)",
    p.id, p.rawText, p.city || null, p.jobType || null, p.industry || null, p.workMode || null,
    p.confirmed, p.createdAt, p.updatedAt, user.id,
  );
  return Response.json(p);
}
