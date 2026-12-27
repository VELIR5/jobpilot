import { all, id, now, one, run } from "./db";
import type { Opportunity, Stage, StageEvent } from "@/domain/opportunities";

export function listOpportunities(userId: string) {
  return all<Omit<Opportunity, "description">>(
    `SELECT id,jobId,title,company,city,salary,CASE WHEN EXISTS(SELECT 1 FROM hidden_jobs h WHERE h.jobId=opportunities.jobId) THEN '' ELSE url END url,stage,notes,nextAction,dueDate,createdAt,updatedAt,revision
     FROM opportunities WHERE userId=? ORDER BY updatedAt DESC, rowid DESC`, userId,
  );
}

export function getOpportunity(userId: string, itemId: string) {
  const item = one<Opportunity>("SELECT * FROM opportunities WHERE id=? AND userId=?", itemId, userId);
  if (item?.jobId && one("SELECT 1 FROM hidden_jobs WHERE jobId=?", item.jobId)) item.url = "";
  return item;
}

export function history(userId: string, itemId: string) {
  return all<StageEvent>(
    `SELECT e.stage,e.createdAt FROM opportunity_events e JOIN opportunities o ON o.id=e.opportunityId
     WHERE o.userId=? AND o.id=? ORDER BY e.createdAt,e.rowid`, userId, itemId,
  );
}

export function recordStage(itemId: string, stage: Stage) {
  run("INSERT INTO opportunity_events VALUES(?,?,?,?)", id(), itemId, stage, now());
}

export type Entry = Pick<Opportunity, "title" | "company" | "city" | "url" | "salary" | "description" | "stage" | "notes" | "nextAction" | "dueDate">;
export function addOpportunity(userId: string, item: Entry, jobId: string | null = null) {
  const itemId = id();
  const stamp = now();
  run(
    `INSERT INTO opportunities(id,userId,jobId,title,company,city,url,description,stage,notes,nextAction,dueDate,salary,createdAt,updatedAt)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    itemId, userId, jobId, item.title, item.company, item.city, item.url, item.description, item.stage,
    item.notes, item.nextAction, item.dueDate, item.salary, stamp, stamp,
  );
  recordStage(itemId, item.stage);
  return itemId;
}
