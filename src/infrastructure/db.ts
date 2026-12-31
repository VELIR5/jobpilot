import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
const root=process.env.LOCALAPPDATA||path.join(process.cwd(),"data");
const dir=process.env.JOBPILOT_DATA_DIR||path.join(root,"JobPilot");mkdirSync(dir,{recursive:true});
const globalDb=globalThis as unknown as {jobpilotDb?:DatabaseSync};
export const db=globalDb.jobpilotDb??new DatabaseSync(path.join(dir,"jobpilot.db"));
globalDb.jobpilotDb=db;
// Serialize concurrent opens (e.g. `next build` collects page data in parallel workers that each
// import this module and touch the DB) instead of failing fast with SQLITE_BUSY. Must be set before
// the WAL switch / DDL below, which take write locks.
db.exec(`PRAGMA busy_timeout=10000;`);
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
// Serialize discovery and additive DDL together across Next build and runtime workers.
transaction(() => {
db.exec(`CREATE TABLE IF NOT EXISTS resumes(id TEXT PRIMARY KEY,fileName TEXT,fileType TEXT,filePath TEXT,confirmed INTEGER DEFAULT 0,currentVersionId TEXT,createdAt TEXT,updatedAt TEXT);
CREATE TABLE IF NOT EXISTS resume_versions(id TEXT PRIMARY KEY,resumeId TEXT,parsedJson TEXT,missingJson TEXT,source TEXT,createdAt TEXT);
CREATE TABLE IF NOT EXISTS preferences(id TEXT PRIMARY KEY,rawText TEXT,city TEXT,jobType TEXT,industry TEXT,workMode TEXT,confirmed INTEGER,createdAt TEXT,updatedAt TEXT);
CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY,name TEXT,url TEXT,sourceType TEXT,verified INTEGER);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,title TEXT,company TEXT,city TEXT,education TEXT,graduationYear INTEGER,workMode TEXT,industry TEXT,description TEXT,applicationType TEXT,applicationUrl TEXT,sourceId TEXT);
CREATE TABLE IF NOT EXISTS match_runs(id TEXT PRIMARY KEY,resumeVersionId TEXT,preferenceId TEXT,createdAt TEXT);
CREATE TABLE IF NOT EXISTS match_results(id TEXT PRIMARY KEY,runId TEXT,jobId TEXT,score INTEGER,eligible INTEGER,reasonsJson TEXT,mismatchJson TEXT,unknownJson TEXT,risksJson TEXT,selected INTEGER DEFAULT 0,UNIQUE(runId,jobId));
CREATE TABLE IF NOT EXISTS application_tasks(id TEXT PRIMARY KEY,jobId TEXT,resumeVersionId TEXT,idempotencyKey TEXT UNIQUE,status TEXT,adapter TEXT,errorCode TEXT,errorSummary TEXT,attempts INTEGER DEFAULT 0,createdAt TEXT,updatedAt TEXT);
CREATE TABLE IF NOT EXISTS application_history(id TEXT PRIMARY KEY,taskId TEXT,status TEXT,reason TEXT,createdAt TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT,updatedAt TEXT);`);
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,passwordHash TEXT NOT NULL,passwordSalt TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user',createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_settings(userId TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,updatedAt TEXT NOT NULL,PRIMARY KEY(userId,key));
CREATE TABLE IF NOT EXISTS user_secrets(userId TEXT NOT NULL,key TEXT NOT NULL,ciphertext TEXT NOT NULL,iv TEXT NOT NULL,tag TEXT NOT NULL,updatedAt TEXT NOT NULL,PRIMARY KEY(userId,key));
CREATE TABLE IF NOT EXISTS miniapp_accounts(openid TEXT PRIMARY KEY,unionid TEXT UNIQUE,emailUserId TEXT UNIQUE,userId TEXT NOT NULL,createdAt TEXT NOT NULL,updatedAt TEXT NOT NULL);`);
db.exec(`
CREATE TABLE IF NOT EXISTS sessions(
  tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_settings_key_value ON user_settings(key,value);
CREATE INDEX IF NOT EXISTS idx_session_user ON sessions(userId, channel);
CREATE INDEX IF NOT EXISTS idx_session_expiry ON sessions(expiresAt);
CREATE TABLE IF NOT EXISTS login_challenges(
  emailHash TEXT PRIMARY KEY, codeHash TEXT NOT NULL, remaining INTEGER NOT NULL,
  issuedAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS request_limits(
  bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expiresAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_limits_expiry ON request_limits(expiresAt);
CREATE TABLE IF NOT EXISTS opportunities(
  id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  jobId TEXT, title TEXT NOT NULL, company TEXT NOT NULL, city TEXT NOT NULL,
  url TEXT NOT NULL, description TEXT NOT NULL, stage TEXT NOT NULL, notes TEXT NOT NULL,
  nextAction TEXT NOT NULL, dueDate TEXT, salary TEXT NOT NULL, createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, UNIQUE(userId,jobId)
);
CREATE INDEX IF NOT EXISTS idx_opps_user ON opportunities(userId,updatedAt DESC);
CREATE TABLE IF NOT EXISTS opportunity_events(
  id TEXT PRIMARY KEY, opportunityId TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  stage TEXT NOT NULL, createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_opportunity ON opportunity_events(opportunityId,createdAt);
CREATE TABLE IF NOT EXISTS orders(
  id TEXT PRIMARY KEY, userId TEXT REFERENCES users(id) ON DELETE SET NULL,
  amountFen INTEGER NOT NULL, status TEXT NOT NULL, providerRef TEXT UNIQUE,
  createdAt INTEGER NOT NULL, paidAt INTEGER, validUntil INTEGER, closedAt INTEGER,
  seller TEXT NOT NULL, appId TEXT NOT NULL, agreement TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(userId,createdAt DESC);
CREATE TABLE IF NOT EXISTS job_reports(
  id TEXT PRIMARY KEY, userId TEXT REFERENCES users(id) ON DELETE SET NULL, jobId TEXT NOT NULL,
  title TEXT NOT NULL, company TEXT NOT NULL, url TEXT NOT NULL, reason TEXT NOT NULL, createdAt TEXT NOT NULL,
  handledAt TEXT, decision TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_report ON job_reports(userId,jobId) WHERE handledAt IS NULL;
CREATE INDEX IF NOT EXISTS idx_reports_pending ON job_reports(handledAt,jobId);
CREATE TABLE IF NOT EXISTS hidden_jobs(jobId TEXT PRIMARY KEY, hiddenAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS moderation_events(id TEXT PRIMARY KEY,jobId TEXT NOT NULL,operatorId TEXT REFERENCES users(id) ON DELETE SET NULL,action TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS file_cleanup(id TEXT PRIMARY KEY, createdAt TEXT NOT NULL);
`);
const jobColumns = db.prepare("PRAGMA table_info(jobs)").all() as Array<{name:string}>;
if (!jobColumns.some((column) => column.name === "applicationEmail")) db.exec("ALTER TABLE jobs ADD COLUMN applicationEmail TEXT");
function ensureColumn(table:string,column:string,definition:string){const columns=db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name:string}>;if(!columns.some(item=>item.name===column))db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)}
ensureColumn("opportunities","importKey","TEXT");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_opportunity_import ON opportunities(userId,importKey) WHERE importKey IS NOT NULL");
ensureColumn("resumes","userId","TEXT");
ensureColumn("preferences","userId","TEXT");
ensureColumn("match_runs","userId","TEXT");
ensureColumn("application_tasks","userId","TEXT");
ensureColumn("match_runs","searchWarning","TEXT");
ensureColumn("match_runs","consumedAt","TEXT");
ensureColumn("jobs","jobFingerprint","TEXT");
ensureColumn("jobs","sourceEvidenceJson","TEXT");
ensureColumn("jobs","sourceVerifiedAt","TEXT");
ensureColumn("jobs","catalogState","TEXT");
ensureColumn("jobs","catalogSourceKey","TEXT");
ensureColumn("jobs","catalogExternalId","TEXT");
ensureColumn("jobs","publishedAt","TEXT");
ensureColumn("jobs","postedOrUpdatedAt","TEXT");
ensureColumn("jobs","expiresAt","TEXT");
ensureColumn("jobs","firstSeenAt","TEXT");
ensureColumn("jobs","lastSeenAt","TEXT");
ensureColumn("jobs","lastCheckedAt","TEXT");
ensureColumn("jobs","contentHash","TEXT");
ensureColumn("application_tasks","recipientEmail","TEXT");
ensureColumn("application_tasks","reviewedTitle","TEXT");
ensureColumn("application_tasks","reviewedDigest","TEXT");
ensureColumn("application_tasks","reviewedCompany","TEXT");
ensureColumn("application_tasks","messageSubject","TEXT");
ensureColumn("application_tasks","messageBodyHash","TEXT");
ensureColumn("application_tasks","sourceEvidenceJson","TEXT");
ensureColumn("application_tasks","providerReference","TEXT");
ensureColumn("application_tasks","submittedAt","TEXT");
ensureColumn("application_tasks","manualRecipientEmail","TEXT");
ensureColumn("application_tasks","processingStartedAt","TEXT");
ensureColumn("match_runs","searchSource","TEXT");
ensureColumn("match_runs","catalogSnapshotAt","TEXT");
db.exec(`CREATE TABLE IF NOT EXISTS catalog_sources(
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  official INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  etag TEXT,
  lastModified TEXT,
  lastFetchedAt TEXT,
  lastSuccessAt TEXT,
  lastError TEXT,
  lastItemCount INTEGER NOT NULL DEFAULT 0,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS catalog_refresh_runs(
  id TEXT PRIMARY KEY,
  startedAt TEXT NOT NULL,
  finishedAt TEXT,
  status TEXT NOT NULL,
  sourceCount INTEGER NOT NULL DEFAULT 0,
  fetchedCount INTEGER NOT NULL DEFAULT 0,
  acceptedCount INTEGER NOT NULL DEFAULT 0,
  rejectedCount INTEGER NOT NULL DEFAULT 0,
  expiredCount INTEGER NOT NULL DEFAULT 0,
  errorSummary TEXT
);
CREATE TABLE IF NOT EXISTS catalog_locks(
  name TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  leaseUntil TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);`);
db.exec("UPDATE jobs SET catalogState='legacy' WHERE catalogState IS NULL");
db.exec(`CREATE INDEX IF NOT EXISTS idx_resumes_user_updated ON resumes(userId,updatedAt DESC);
CREATE INDEX IF NOT EXISTS idx_versions_resume_created ON resume_versions(resumeId,createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_preferences_user_updated ON preferences(userId,updatedAt DESC);
CREATE INDEX IF NOT EXISTS idx_history_status_created ON application_history(status,createdAt);
CREATE INDEX IF NOT EXISTS idx_history_task_created ON application_history(taskId,createdAt);
CREATE INDEX IF NOT EXISTS idx_match_runs_user_created ON match_runs(userId,createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_match_job ON match_results(jobId);
CREATE INDEX IF NOT EXISTS idx_task_job ON application_tasks(jobId);
CREATE INDEX IF NOT EXISTS idx_match_results_run_score ON match_results(runId,score DESC);
CREATE INDEX IF NOT EXISTS idx_task_processing_time ON application_tasks(processingStartedAt) WHERE status='PROCESSING';
CREATE INDEX IF NOT EXISTS idx_application_tasks_user_updated ON application_tasks(userId,updatedAt DESC);
CREATE INDEX IF NOT EXISTS idx_application_tasks_user_key ON application_tasks(userId,idempotencyKey);
CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(sourceId);
CREATE INDEX IF NOT EXISTS idx_jobs_fingerprint ON jobs(jobFingerprint);
CREATE INDEX IF NOT EXISTS idx_jobs_catalog_freshness ON jobs(catalogState,lastSeenAt DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_catalog_identity ON jobs(catalogSourceKey,catalogExternalId);
CREATE INDEX IF NOT EXISTS idx_catalog_sources_enabled ON catalog_sources(enabled,lastSuccessAt DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_refresh_runs_started ON catalog_refresh_runs(startedAt DESC);`);
const legacyOwnerSetting = one<{ value?: string }>("SELECT value FROM settings WHERE key='smtpUser'");
const legacyOwnerEmail = process.env.JOBPILOT_OWNER_EMAIL || legacyOwnerSetting?.value;
const inviteHash = process.env.JOBPILOT_INVITE_PASSWORD_HASH;
if (legacyOwnerEmail && inviteHash && !one("SELECT 1 FROM settings WHERE key='legacyOwnerImported'")) {
  const ownerEmail = legacyOwnerEmail.toLowerCase();
  const existing = one<{ id: string }>("SELECT id FROM users WHERE email=?", ownerEmail);
  const ownerId = existing?.id || crypto.randomUUID();
  const stamp = new Date().toISOString();
  if (!existing) run("INSERT INTO users VALUES(?,?,?,?,?,?)", ownerId, ownerEmail, "", "disabled", "owner", stamp);
  for (const table of ["resumes", "preferences", "match_runs", "application_tasks"])
    run("UPDATE " + table + " SET userId=? WHERE userId IS NULL", ownerId);
  for (const key of ["smtpHost", "smtpPort", "smtpUser", "smtpFrom"]) {
    const row = one<{ value: string; updatedAt: string }>("SELECT value,updatedAt FROM settings WHERE key=?", key);
    if (row) run("INSERT OR IGNORE INTO user_settings VALUES(?,?,?,?)", ownerId, key, row.value, row.updatedAt);
  }
  run("INSERT OR IGNORE INTO settings VALUES(?,?,?)", "legacyOwnerImported", "1", stamp);
}
// A match run becomes historical once it has produced application tasks. Backfill older completed runs
// without deleting their results or application evidence.
if (!one("SELECT 1 FROM settings WHERE key='consumedBackfillV1'")) {
db.exec(`UPDATE match_runs
SET consumedAt=(
  SELECT MAX(t.createdAt)
  FROM match_results r
  JOIN application_tasks t
    ON t.jobId=r.jobId
   AND t.userId=match_runs.userId
   AND t.resumeVersionId=match_runs.resumeVersionId
  WHERE r.runId=match_runs.id
    AND t.createdAt>=match_runs.createdAt
)
WHERE consumedAt IS NULL
  AND EXISTS(
    SELECT 1
    FROM match_results r
    JOIN application_tasks t
      ON t.jobId=r.jobId
     AND t.userId=match_runs.userId
     AND t.resumeVersionId=match_runs.resumeVersionId
    WHERE r.runId=match_runs.id
      AND t.createdAt>=match_runs.createdAt
  )`);
run("INSERT INTO settings VALUES(?,?,?)", "consumedBackfillV1", "1", new Date().toISOString());
}
});
export const now=()=>new Date().toISOString();export const id=()=>crypto.randomUUID();
export function one<T=any>(sql:string,...args:any[]){return db.prepare(sql).get(...args) as T|undefined}
export function all<T=any>(sql:string,...args:any[]){return db.prepare(sql).all(...args) as T[]}
export function run(sql:string,...args:any[]){return db.prepare(sql).run(...args)}
export function transaction<T>(fn:()=>T){db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value}catch(e){db.exec("ROLLBACK");throw e}}
