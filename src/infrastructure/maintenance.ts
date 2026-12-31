import { all, id, run, transaction } from "./db";

const STALE_MS = 10 * 60_000;
const interrupted = "上次处理已中断，发送状态未知。请检查发件记录或密送副本，再决定是否重试。";

// A crash may occur on either side of the provider accepting the message.
// Never replay interrupted deliveries automatically.
export function maintainRuntime(at = Date.now()) {
  const cutoff = new Date(at - STALE_MS).toISOString();
  const stamp = new Date(at).toISOString();
  return transaction(() => {
    run("DELETE FROM sessions WHERE expiresAt<=?", at);
    run("DELETE FROM login_challenges WHERE expiresAt<=? OR remaining<=0", at);
    run("DELETE FROM request_limits WHERE expiresAt<=?", at);
    run("DELETE FROM user_settings WHERE key='miniappBinding' AND updatedAt<=?", new Date(at - 300_000).toISOString());
    const tasks = all<{ id: string }>(
      `UPDATE application_tasks SET status='NEEDS_USER',errorCode='DELIVERY_UNKNOWN',errorSummary=?,
       processingStartedAt=NULL,updatedAt=? WHERE status='PROCESSING'
       AND COALESCE(processingStartedAt,updatedAt,createdAt)<? RETURNING id`, interrupted, stamp, cutoff,
    );
    for (const task of tasks)
      run("INSERT INTO application_history VALUES(?,?,?,?,?)", id(), task.id, "NEEDS_USER", interrupted, stamp);
    return tasks.length;
  });
}
