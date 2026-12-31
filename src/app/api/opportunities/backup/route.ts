import { ARCHIVE_BYTES, BOARD_CAPACITY, boardArchive, type BoardArchive } from "@/domain/board-archive";
import { authenticated, json, problem, readLimited } from "@/infrastructure/api";
import { all, id, one, run, transaction } from "@/infrastructure/db";
import { take, throttled } from "@/infrastructure/limits";
import type { StageEvent } from "@/domain/opportunities";

export const GET = authenticated((request, user) => {
  if (request.headers.has("authorization")) return problem("请在网页端导出看板", 403);
  const snapshot = transaction(() => {
    const events = new Map<string, StageEvent[]>();
    for (const { opportunityId, ...event } of all<StageEvent & { opportunityId: string }>(
      `SELECT e.opportunityId,e.stage,e.createdAt FROM opportunity_events e JOIN opportunities o ON o.id=e.opportunityId
       WHERE o.userId=? ORDER BY e.createdAt,e.rowid`, user.id)) {
      const rows = events.get(opportunityId) ?? [];
      rows.push(event);
      events.set(opportunityId, rows);
    }
    const items = all(
      `SELECT o.id,o.importKey,o.title,o.company,o.city,o.salary,o.description,o.notes,o.stage,o.nextAction,o.dueDate,
       o.createdAt,o.updatedAt,o.revision,CASE WHEN h.jobId IS NULL THEN o.url ELSE '' END url
       FROM opportunities o LEFT JOIN hidden_jobs h ON h.jobId=o.jobId
       WHERE o.userId=? ORDER BY o.updatedAt DESC,o.rowid DESC`, user.id,
    ).map(({ id: localId, importKey, ...item }) => ({
      ...item, id: importKey || localId, jobId: null, events: events.get(localId) ?? [],
    }));
    return { version: 1, items };
  });
  return Response.json(snapshot, { headers: { "Cache-Control": "private, no-store",
    "Content-Disposition": 'attachment; filename="JobPilot-backup.json"' } });
});

function merge(userId: string, archive: BoardArchive) {
  const known = new Set<string>();
  const existing = all<{ id: string; importKey: string | null }>(
    "SELECT id,importKey FROM opportunities WHERE userId=?", userId);
  for (const item of existing) {
    known.add(item.id);
    if (item.importKey) known.add(item.importKey);
  }
  const incoming = archive.items.filter(item => !known.has(item.id));
  if (incoming.length + existing.length > BOARD_CAPACITY)
    return problem("导入后将超过看板容量，未写入任何记录", 409);
  for (const item of incoming.reverse()) {
    const localId = id();
    run(`INSERT INTO opportunities(id,userId,importKey,title,company,city,url,description,stage,notes,
         nextAction,dueDate,salary,createdAt,updatedAt,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      localId, userId, item.id, item.title, item.company, item.city, item.url, item.description, item.stage,
      item.notes, item.nextAction, item.dueDate, item.salary, item.createdAt, item.updatedAt, item.revision);
    const events = item.events.length ? item.events : [{ stage: item.stage, createdAt: item.createdAt }];
    for (const event of events)
      run("INSERT INTO opportunity_events VALUES(?,?,?,?)", id(), localId, event.stage, event.createdAt);
  }
  return json({ added: incoming.length, skipped: archive.items.length - incoming.length });
}

export const POST = authenticated(async (request, user) => {
  if (request.headers.has("authorization") || request.headers.get("x-jobpilot-action") !== "account")
    return problem("请在网页端导入看板", 403);
  if (!take("import:" + user.id, 32, 60_000)) return throttled();
  const bytes = await readLimited(request, ARCHIVE_BYTES);
  if (!bytes) return problem("请选择 10 MB 以内的看板备份", 413);
  let data;
  try { data = JSON.parse(bytes.toString("utf8")); }
  catch { return problem("备份文件格式无效", 400); }
  const parsed = boardArchive.safeParse(data);
  if (!parsed.success) return problem("备份内容或记录格式有误，未导入任何职位", 400);
  return transaction(() => {
    if (!one("SELECT 1 FROM users WHERE id=?", user.id)) return problem("请重新登录", 401);
    return merge(user.id, parsed.data);
  });
}, { customBody: true });
