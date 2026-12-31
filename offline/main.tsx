declare const __JOBPILOT_VERSION__: string;
import { createRoot } from "react-dom/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ARCHIVE_BYTES, boardArchive as archive, parseBackup, type BoardArchive as Archive } from "@/domain/board-archive";
import { allowNavigation } from "@/components/edit-guard";
import { Brand } from "@/components/Brand";
import { Tracker, OpportunityEditor } from "@/components/Tracker";
import { LocalDemo } from "@/components/LocalDemo";
import { DataClient, download } from "@/components/resource";
import { entry } from "@/domain/entry";
import { prepareBrief } from "@/domain/insights";

const KEY = "jobpilot.offline.board.v1";
let temporary = false;
let memory: Archive = { version: 1, items: [] };

function read(): Archive {
  if (temporary) return memory;
  let raw;
  try { raw = localStorage.getItem(KEY); }
  catch { temporary = true; return memory; }
  if (!raw) return { version: 1, items: [] };
  try { return archive.parse(JSON.parse(raw)); }
  catch { throw new Error("本地数据格式异常，请先导出原始备份再恢复。"); }
}

function persist(data: Archive) {
  const value = JSON.stringify(data);
  if (!temporary) {
    try { localStorage.setItem(KEY, value); }
    catch { throw new Error("本地空间不足或无法保存，请先备份当前看板。"); }
  }
  memory = data;
}

function localId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(bytes, (b,i) => ([4,6,8,10].includes(i) ? "-" : "") + b.toString(16).padStart(2,"0")).join("");
}

function adapter(summary: React.RefObject<string>) {
  return async function transact<T>(path: string, method = "GET", data?: unknown): Promise<T> {
    if (path === "/api/insights") return { analysis: prepareBrief((data as {description: string}).description, summary.current, []),
      plan: { included: true, paid: false } } as T;
    const store = read();
    const items = [...store.items];
    if (method === "GET") {
      const id = new URL(path, "https://local.invalid").searchParams.get("id");
      if (!id) return { items } as T;
      const item = items.find(v => v.id === id);
      if (!item) throw new Error("找不到这条职位记录");
      return { item, events: item.events } as T;
    }
    const input = data as { id?: string; revision?: number };
    const index = items.findIndex(v => v.id === input.id);
    const old = items[index];
    if (method !== "POST" && (!old || old.revision !== input.revision))
      throw new Error("其他窗口已经修改此记录，请重新打开。");
    if (method === "DELETE") items.splice(index, 1);
    else {
      const parsed = entry.safeParse(input);
      if (!parsed.success) throw new Error("请核对职位、公司、日期和链接格式");
      if (old) items.splice(index, 1);
      const stamp = new Date().toISOString();
      const stage = parsed.data.stage;
      const events = [...(old?.events || [])];
      if (old?.stage !== stage) events.push({ stage, createdAt: stamp });
      items.unshift({ ...parsed.data, id: old?.id || localId(), jobId: null,
        revision: (old?.revision || 0) + 1, createdAt: old?.createdAt || stamp, updatedAt: stamp, events });
    }
    const validated = archive.safeParse({ version: 1, items });
    if (!validated.success) throw new Error("看板容量或内容超过限制，请先导出备份。");
    if (new Blob([JSON.stringify(validated.data)]).size > ARCHIVE_BYTES) throw new Error("备份将超过 10MB，请先整理旧记录。");
    persist(validated.data);
    return { ok: true } as T;
  };
}

function Offline() {
  const [path, setPath] = useState(location.hash.slice(1) || "/tracker");
  const [restoreData, setRestoreData] = useState<Archive | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [summary, setSummary] = useState("");
  const [draft, setDraft] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const summaryRef = useRef("");
  summaryRef.current = summary;
  const client = useMemo(() => adapter(summaryRef), []);
  const editing = /^\/tracker\/(?:new|[\da-f-]{36})(?:\?|$)/.test(path);
  const go = (next: string) => { location.hash = next; };
  useEffect(() => {
    const navigate = () => {
      if (!allowNavigation()) { history.replaceState(null, "", "#" + path); return; }
      setRestoreData(null); setPath(location.hash.slice(1) || "/tracker"); setNotice(""); scrollTo(0,0);
    };
    const update = () => { if (!editing) setRevision(v => v + 1); };
    addEventListener("hashchange", navigate);
    addEventListener("storage", update);
    return () => { removeEventListener("hashchange", navigate); removeEventListener("storage", update); };
  }, [editing, path]);
  async function restore(upload: File) {
    try {
      setRestoreData(null);
      if (upload.size > ARCHIVE_BYTES) { setNotice("离线版最多恢复 10 MiB。较大的备份请使用网页版分批导入。"); return; }
      const value = parseBackup(await upload.text());
      setRestoreData(value);
      setNotice("");
    } catch { setNotice("无法恢复，请使用网页版或离线版的有效看板备份，并确认有足够空间。"); }
  }
  function applyBackup(replace: boolean) {
    if (!restoreData) return;
    try {
      const previous = replace ? [] : read().items;
      const known = new Set(previous.map(item => item.id));
      const incoming = restoreData.items.filter(item => !known.has(item.id));
      const merged = archive.parse({ version: 1, items: [...incoming, ...previous] });
      if (new Blob([JSON.stringify(merged)]).size > ARCHIVE_BYTES) throw new Error();
      if (replace && !confirm("确认覆盖当前看板？此操作无法撤销，请先导出备份。")) return;
      persist(merged);
      setRevision(v => v + 1);
      setNotice(replace ? "已从备份恢复 " + incoming.length + " 条记录。" :
        "已添加 " + incoming.length + " 条，跳过 " + (restoreData.items.length - incoming.length) + " 条已有记录。");
      setRestoreData(null);
    } catch { setNotice("当前内容无法合并或空间不足，原看板未修改。"); }
  }
  return <DataClient.Provider value={client}><div className="jp-offline">
    <header className="jp-app-head"><Brand href="#/tracker"/><div>
      <button onClick={() => go("/tracker")}>求职看板</button>
      <button onClick={() => go("/compare")}>关键词对照</button>
    </div></header>
    <p className="jp-storage muted">{temporary ? "浏览器禁止本地存储，关闭前请导出备份。" :
      "离线版 · 看板保存在当前浏览器，移动文件、清理缓存或更换设备前请导出备份。"} 不会联网同步、发送邮件或扣费。</p>
    {path === "/compare" ? <LocalDemo/> : editing ? <>
      <details className="jp-box form-grid" open={!summary}><summary>本次使用的个人经历 · 仅在当前窗口内保留</summary>
        <textarea aria-label="个人经历" value={draft} maxLength={10000} onChange={e => setDraft(e.target.value)} placeholder="粘贴经历后点击下方按钮，再在职位描述旁对照简历。" />
        <button className="jp-text-btn" onClick={() => { setSummary(draft.trim()); setNotice(draft.trim() ? "本次经历已更新。" : "个人经历已清空。"); }}>使用这段经历</button>
        {summary && <button onClick={() => { setSummary(""); setDraft(""); setNotice(""); }}>清空经历</button>}
        {notice && <p role="status">{notice}</p>}
      </details>
      <OpportunityEditor key={path} analysisRevision={summary} id={path.split("?")[0].split("/")[2]} go={go} resumeReady={!!summary} search={path.includes("?") ? path.slice(path.indexOf("?")) : ""}/>
    </> : <>
      <Tracker key={path + revision} go={go} search={path.includes("?") ? path.slice(path.indexOf("?")) : ""}/>
      <footer className="jp-footer">
        <span>JobPilot {__JOBPILOT_VERSION__} · 离线版</span>
        <button onClick={() => {
          const value = temporary ? JSON.stringify(memory) : localStorage.getItem(KEY) || JSON.stringify(memory);
          download("JobPilot-backup.json", value, "application/json;charset=utf-8");
        }}>导出备份</button>
        <input type="file" hidden accept=".json" ref={file} onChange={e => {
          const upload = e.target.files?.[0]; if (upload) void restore(upload); e.target.value = "";
        }}/>
        <button onClick={() => file.current?.click()}>恢复备份</button>
        <button className="jp-danger" onClick={() => {
          if (!confirm("永久清空这个浏览器里的离线看板和经历？请先导出备份。")) return;
          if (!temporary) localStorage.removeItem(KEY);
          setRestoreData(null);
          memory = { version: 1, items: [] }; setSummary(""); setDraft(""); setRevision(v => v + 1); setNotice("已清空离线看板。");
        }}>清空数据</button>
      </footer>
      {restoreData && <div className="jp-box" role="group" aria-label="选择恢复方式">
        <p>备份含 {restoreData.items.length} 条记录。合并时保留本地笔记和已有阶段，跳过重复编号。</p>
        <div className="jp-actions">
          <button className="jp-btn" onClick={() => applyBackup(false)}>合并新记录</button>
          <button className="jp-danger" onClick={() => applyBackup(true)}>覆盖当前看板</button>
          <button onClick={() => setRestoreData(null)}>取消</button>
        </div>
      </div>}
      {notice && <p role="status">{notice}</p>}
    </>}
  </div></DataClient.Provider>;
}

try { read(); } catch { /* Allow recovery from the backup controls. */ }
createRoot(document.getElementById("root")!).render(<Offline/>);
