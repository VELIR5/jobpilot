"use client";
import { useEditGuard } from "./edit-guard";
import { BoardTools } from "./BoardTools";
import { useContext, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookmarkPlus, CalendarDays, Check, ChevronRight, CircleCheck, ClipboardList, ExternalLink, FileText, Plus, Printer, Search, Trash2 } from "lucide-react";
import { STAGES, STAGE_LABEL, localDay, reminders, scheduled, boardCalendar, calendarEntry, type Opportunity, type Stage, type StageEvent } from "@/domain/opportunities";
import type { prepareBrief } from "@/domain/insights";
import { api, DataClient, download, message, useResource } from "./resource";

export type Go = (path: string) => void;
type Listing = { items: Omit<Opportunity, "description">[] };
type Detail = { item: Opportunity; events: StageEvent[] };
type Brief = ReturnType<typeof prepareBrief>;
type Insight = { analysis: Omit<Brief, "pairs" | "questions"> & Partial<Pick<Brief, "pairs" | "questions">>; plan: { paid: boolean; included: boolean } };

export function SaveToBoard({ source, go }: { source: { taskId: string } | { resultId: string }; go: Go }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="jp-save"><button type="button" disabled={busy} onClick={async () => {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ id: string }>("/api/opportunities", "POST", source);
      go("/tracker/" + data.id);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }}><BookmarkPlus size={16}/>{busy ? "正在保存…" : "加入看板跟进"}</button>
    {error && <span role="alert" className="error">{error}</span>}</div>;
}

export function Dashboard({ state, go }: { state: { services: { catalog: boolean; delivery: boolean }; resume?: { confirmed: boolean; fileName: string }; preference?: { rawText: string }; run?: { results?: unknown[] }; tasks: { status: string }[]; waitingCount?: number }; go: Go }) {
  const { data, error, reload } = useResource<Listing>("/api/opportunities?view=summary");
  const items = data?.items || [];
  const due = reminders(items);
  const waiting = state.waitingCount ?? state.tasks.filter(t => ["WAITING", "NEEDS_USER", "FAILED"].includes(t.status)).length;
  const resume = state.resume;
  const metrics: Array<[string, number | string, string]> = [
    ["跟进中的职位", data ? items.filter(v => v.stage !== "closed").length : "—", "/tracker"],
    ["面试中", data ? items.filter(v => v.stage === "interview").length : "—", "/tracker?stage=interview"],
    state.services.catalog || state.services.delivery || waiting
      ? ["待处理投递", waiting, "/applications"]
      : ["到期跟进", data ? due.length : "—", "/tracker?due=1"],
  ];
  return <section className="jp-dashboard">
    <div className="jp-section-title"><div><div className="jp-kicker">求职概览</div><h1>今天的安排</h1></div>
      <button className="jp-btn" onClick={() => go("/tracker/new")}><Plus size={18}/>添加职位</button></div>
    <div className="jp-metrics">
      {metrics.map(([label, count, url]) =>
        <button key={label} onClick={() => go(url)}><span>{label}<ChevronRight size={16}/></span><b>{count}</b></button>)}
    </div>
    <div className="jp-dash-grid">
      <div className="jp-box">
        <div className="jp-line"><h2>到期跟进</h2><button className="jp-text-btn" onClick={() => go("/tracker?due=1")}>查看全部 <ArrowRight size={15}/></button></div>
        {error ? <button onClick={reload}>{error} · 重试</button> : !data ? <p role="status">正在读取看板…</p> : due.length ?
          due.slice(0, 5).map(item => <button key={item.id} className="jp-list-row" onClick={() => go("/tracker/" + item.id)}>
            <div><b>{item.nextAction || "跟进进度"}</b><small>{item.company} · {item.title}</small></div>
            <span className={item.dueDate! < localDay() ? "jp-overdue" : ""}>{item.dueDate}</span>
          </button>) : <div className="jp-quiet"><CircleCheck/><h3>{items.length ? "今天没有到期事项" : "从一个感兴趣的职位开始"}</h3>
            <p>{items.length ? "为职位设置下次跟进日期，到期后会出现在这里。" : "粘贴职位描述，记下下一步。无需先上传简历。"}</p>
            <button className="jp-outline" onClick={() => go(items.length ? "/tracker" : "/tracker/new")}>{items.length ? "打开看板" : "记录第一个职位"}</button></div>}
      </div>
      <div className="jp-box"><h2>求职资料</h2>
        <button className="jp-list-row" onClick={() => go(resume ? "/onboarding/confirm" : "/onboarding/resume")}><FileText size={20}/><div><b>{resume ? resume.confirmed ? "核对简历" : "确认简历信息" : "上传简历"}</b><small>{resume?.fileName || "用于岗位匹配与分析"}</small></div><ChevronRight/></button>
        {state.services.catalog && <button className="jp-list-row" onClick={() => go("/onboarding/preferences")}><ClipboardList size={20}/><div><b>求职偏好</b><small>{state.preference?.rawText || "设置岗位、城市和工作方式"}</small></div><ChevronRight/></button>}
        <button className="jp-btn" onClick={() => go(!resume?.confirmed ? resume ? "/onboarding/confirm" : "/onboarding/resume" : !state.services.catalog ? "/tracker" : !state.preference ? "/onboarding/preferences" : "/matches")}>
          {resume?.confirmed ? !state.services.catalog ? "打开看板准备面试" : state.preference ? "查看岗位匹配" : "设置求职偏好" : resume ? "继续确认简历" : state.services.catalog ? "开始简历匹配" : "上传求职简历"} <ArrowRight size={18}/>
        </button>
      </div>
    </div>
    {items.length > 0 && <section className="jp-box jp-recent"><div className="jp-line"><h2>最近更新</h2><button className="jp-text-btn" onClick={() => go("/tracker")}>打开看板</button></div>
      {items.slice(0, 4).map(item => <button className="jp-list-row" key={item.id} onClick={() => go("/tracker/" + item.id)}>
        <div><b>{item.title}</b><small>{item.company}</small></div><span className={"jp-stage " + item.stage}>{STAGE_LABEL[item.stage]}</span></button>)}</section>}
  </section>;
}

export function Tracker({ go, search }: { go: Go; search: string }) {
  const { data, error, reload } = useResource<Listing>("/api/opportunities");
  const client = useContext(DataClient);
  const params = new URLSearchParams(search);
  const [filter, setFilter] = useState<string>(STAGES.find(s => s === params.get("stage")) || (params.get("due") ? "due" : params.get("agenda") ? "agenda" : "all"));
  const [query, setQuery] = useState("");
  const items = data?.items || [];
  const ready = new Set(reminders(items).map(v => v.id));
  const calendar = scheduled(items);
  const ordered = filter === "agenda" || filter === "due";
  const keyword = query.toLowerCase().trim();
  const visible = (ordered ? calendar : items).filter(v =>
    (filter === "all" || filter === "agenda" || filter === v.stage || (filter === "due" && ready.has(v.id))) &&
    (!keyword || [v.company, v.title, v.notes, v.city, v.nextAction].join(" ").toLowerCase().includes(keyword)));
  const scheduledVisible = visible.filter(item => item.stage !== "closed" && item.dueDate);
  const [limit, setLimit] = useState(60);
  const [expanded, setExpanded] = useState<Partial<Record<Stage, number>>>({});
  useEffect(() => { setLimit(60); setExpanded({}); }, [filter, query]);
  const backParams = new URLSearchParams();
  if (filter === "due") backParams.set("due", "1");
  else if (filter === "agenda") backParams.set("agenda", "1");
  else if (filter !== "all") backParams.set("stage", filter);
  const backSearch = backParams.size ? "?" + backParams : "";
  const stages = STAGES.filter(s => filter === "all" || filter === s);
  return <section>
    <div className="jp-section-title"><div><div className="jp-kicker">机会管理</div><h1>求职看板</h1></div>
      <button className="jp-btn" onClick={() => go("/tracker/new")}><Plus size={18}/>添加职位</button></div>
    {client === api && <BoardTools reload={reload}/>}
    <div className="jp-tools"><label><Search size={17}/><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索公司、职位、城市或笔记" aria-label="搜索看板"/></label>
      <select aria-label="筛选阶段" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">全部阶段 · {items.length}</option><option value="due">到期跟进 · {ready.size}</option>
        <option value="agenda">全部日程 · {calendar.length}</option>
        {STAGES.map(stage => <option key={stage} value={stage}>{STAGE_LABEL[stage]} · {items.filter(item => item.stage === stage).length}</option>)}
      </select></div>
    {!error && scheduledVisible.length > 0 && <div className="jp-line jp-agenda-tools">
      <button className="jp-text-btn" type="button" onClick={() => setFilter(ordered ? "all" : "agenda")}>
        {ordered ? "按阶段查看" : "按跟进日期查看"}</button>
      <button type="button" className="jp-text-btn" onClick={() =>
        download("JobPilot-follow-ups.ics", boardCalendar(scheduledVisible), "text/calendar;charset=utf-8")}>
        <CalendarDays size={16}/>导出日历 · {scheduledVisible.length} 项</button>
    </div>}
    {error ? <button onClick={reload}>{error} · 重试</button> : !data ? <p role="status">正在读取看板…</p> : !visible.length ?
      <div className="jp-box jp-quiet"><ClipboardList/><h2>{items.length ? "没有符合条件的记录" : "把机会放进看板"}</h2>
        <p>{items.length ? "试试其他关键词或查看全部阶段。" : "添加职位和下次跟进日期，随时查看你的求职进度。"}</p>
        <button onClick={() => { if (items.length) { setQuery(""); setFilter("all"); } else go("/tracker/new"); }}>{items.length ? "清除筛选" : "添加第一个职位"}</button></div> :
      ordered ? <div className="jp-box jp-agenda">
        {visible.slice(0, limit).map(v => <button className="jp-list-row" key={v.id}
          onClick={() => go("/tracker/" + v.id + "?back=" + encodeURIComponent(backSearch))}>
          <time dateTime={v.dueDate!} className={ready.has(v.id) ? "jp-overdue" : ""}>{v.dueDate}</time>
          <div><b>{v.nextAction || "求职跟进"}</b><small>{v.title} · {v.company}</small></div>
          <span className={"jp-stage " + v.stage}>{STAGE_LABEL[v.stage]}</span>
        </button>)}
        {visible.length > limit && <button className="jp-text-btn" onClick={() => setLimit(v => v + 60)}>查看更多日程</button>}
      </div> : <div className={"jp-board" + (stages.length === 1 ? " jp-single" : "")}>
        {stages.map(stage => {
          const group = visible.filter(item => item.stage === stage);
          const count = expanded[stage] || 40;
          return <section key={stage} className={"jp-lane " + stage}><h2><i/>{STAGE_LABEL[stage]} <span>{group.length}</span></h2>
            {group.slice(0, count).map(item => <button key={item.id} className="jp-card" onClick={() => go("/tracker/" + item.id + "?back=" + encodeURIComponent(backSearch))}>
              <strong>{item.title}</strong><small>{item.company}{item.city && " · " + item.city}</small>
              {item.salary && <b>{item.salary}</b>}
              {item.nextAction && <p>{item.nextAction}</p>}
              {item.dueDate && stage !== "closed" && <span className={ready.has(item.id) ? "jp-overdue" : ""}><CalendarDays size={14}/>{item.dueDate}</span>}
            </button>)}
            {group.length > count && <button className="jp-text-btn" onClick={() =>
              setExpanded(v => ({ ...v, [stage]: count + 40 }))}>继续查看 · 余 {group.length - count} 条</button>}
            {!group.length && <small>暂无职位</small>}
          </section>;
        })}
      </div>}
  </section>;
}

function Analysis({ resumeReady, go, description }: { resumeReady: boolean; go: Go; description: string }) {
  const client = useContext(DataClient);
  const [result, setResult] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const analysis = result?.analysis;
  return <section className="jp-box jp-analysis"><div className="jp-line"><h2>岗位准备清单</h2>
    {analysis?.pairs && <button type="button" className="jp-text-btn" onClick={() => window.print()}><Printer size={16}/>打印 / 存为 PDF</button>}</div>
    <p className="muted">{client === api ? "使用当前已确认的简历摘要和技能，在本站对照岗位原文。" : "在当前浏览器中对照本次输入的个人经历。"}结果不代表面试或录用概率。</p>
    {!resumeReady ? <p>{client === api ? "保存职位后，请在首页确认简历。" : "请在页面上方填写个人经历，文字不会保存。"}</p> : <button type="button" disabled={busy || description.trim().length < 20} onClick={async () => {
      setBusy(true); setError("");
      try { setResult(await client<Insight>("/api/insights", "POST", { description })); }
      catch (e) { setError(message(e)); }
      finally { setBusy(false); }
    }}>{busy ? "分析中…" : description.trim().length < 20 ? "请先填写至少 20 字职位描述" : "对照我的简历"}</button>}
    {error && <p className="error" role="alert">{error}</p>}
    {analysis && <div className="jp-result" aria-live="polite">
      <h3>简历中已提及</h3><div className="jp-chips">{analysis.present.map(s => <span key={s}><Check size={14}/>{s}</span>)}{!analysis.present.length && "尚未识别到共用关键词"}</div>
      <h3>职位提到，简历中暂未找到</h3><div className="jp-chips">{analysis.missing.map(s => <span key={s} className="jp-amber">{s}</span>)}{!analysis.missing.length && "未发现其他已知关键词"}</div>
      <p>请核对原文。只在确实具备相关经验时补充实例。</p>
      {analysis.evidence.length > 0 && <><h3>重点原文</h3><ul>{analysis.evidence.map((s,i) => <li key={i}>{s}</li>)}</ul></>}
      {analysis.pairs ? <>
        {analysis.pairs.length > 0 && <h3>逐项准备经历</h3>}
        {analysis.pairs.map(v => <article key={v.skill}><b>{v.skill}</b><p>岗位 · {v.job}</p><p>简历 · {v.resume}</p></article>)}
        <h3>面试前练习</h3><ol>{analysis.questions?.map((s,i) => <li key={i}>{s}</li>)}</ol>
      </> : <button type="button" onClick={() => go("/profile")}>了解 Pro 的逐项对照与面试练习</button>}
    </div>}
  </section>;
}

export function OpportunityEditor({ id, go, resumeReady, search, analysisRevision }: { id: string; go: Go; resumeReady: boolean; search: string; analysisRevision?: string }) {
  if (id === "new") return <Editor go={go} resumeReady={resumeReady} analysisRevision={analysisRevision} back="/tracker"/>;
  return <Existing id={id} go={go} resumeReady={resumeReady} search={search} analysisRevision={analysisRevision}/>;
}
function Existing({ id, go, resumeReady, search, analysisRevision }: { id: string; go: Go; resumeReady: boolean; search: string; analysisRevision?: string }) {
  const { data, error, reload } = useResource<Detail>("/api/opportunities?id=" + encodeURIComponent(id));
  const back = new URLSearchParams(search).get("back") || "";
  if (error) return <><button onClick={() => go("/tracker")}>返回看板</button><p role="alert">{error}</p><button onClick={reload}>重试</button></>;
  if (!data) return <p role="status">正在打开职位…</p>;
  return <Editor go={go} analysisRevision={analysisRevision} detail={data} resumeReady={resumeReady} back={"/tracker" + (back.startsWith("?") ? back : "")}/>;
}

function Editor({ detail, go, resumeReady, back, analysisRevision }: { detail?: Detail; go: Go; resumeReady: boolean; back: string; analysisRevision?: string }) {
  const client = useContext(DataClient);
  const v = detail?.item;
  const dirty = useEditGuard();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [description, setDescription] = useState(v?.description || "");
  const [stage, setStage] = useState<Stage>(v?.stage || "saved");
  async function save(form?: HTMLFormElement) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError("");
    const fields = form ? Object.fromEntries(new FormData(form)) : null;
    try {
      await client("/api/opportunities", !form ? "DELETE" : v ? "PATCH" : "POST", {
        id: v?.id, revision: v?.revision, ...fields, dueDate: fields?.dueDate || null,
      });
      dirty.current = false;
      go(back);
    } catch (e) { setError(message(e)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <section className="jp-editor">
    <button className="back" onClick={() => go(back)}><ArrowLeft size={17}/> 返回看板</button>
    <h1>{v?.title || "添加职位"}</h1>
    <div className="jp-dash-grid">
      <form className="jp-box form-grid" onChange={() => { dirty.current = true; }} onSubmit={e => { e.preventDefault(); void save(e.currentTarget); }}>
        <fieldset className="jp-edit-fields" disabled={busy}>
        <div className="jp-columns">
          <label>职位名称<input name="title" required maxLength={240} defaultValue={v?.title} placeholder="例如 产品经理"/></label>
          <label>公司<input name="company" required maxLength={240} defaultValue={v?.company} placeholder="公司名称"/></label>
          <label>城市<input name="city" maxLength={120} defaultValue={v?.city}/></label>
          <label>薪资范围<input name="salary" maxLength={100} defaultValue={v?.salary} placeholder="如 15–20K · 13 薪"/></label>
        </div>
        <label>职位链接<input name="url" type="url" maxLength={2000} defaultValue={v?.url} placeholder="https://"/></label>
        {v?.url && <a href={v.url} target="_blank" rel="noreferrer">打开已保存的链接 <ExternalLink size={14}/></a>}
        <label>职位描述<textarea name="description" rows={6} maxLength={16000} value={description} onChange={e => setDescription(e.target.value)} placeholder="粘贴原文，用于对照简历"/></label>
        <div className="jp-columns">
          <label>求职阶段<select name="stage" value={stage} onChange={e => setStage(e.target.value as Stage)}>
            {STAGES.map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
          <label>下次跟进<input type="date" name="dueDate" defaultValue={v?.dueDate || ""}/></label>
        </div>
        <label>下一步<input name="nextAction" maxLength={240} defaultValue={v?.nextAction} placeholder="如 确认二面时间"/></label>
        <label>私人笔记<textarea name="notes" rows={3} maxLength={4000} defaultValue={v?.notes} placeholder="记录沟通内容、面试问题或复盘"/></label>
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="jp-btn" disabled={busy}>{busy ? "处理中…" : "保存到看板"}</button>
        {v && <div className="jp-line">
          {v.dueDate && v.stage !== "closed" && <button type="button" className="jp-text-btn" onClick={() => download("JobPilot.ics", calendarEntry(v), "text/calendar;charset=utf-8")}><CalendarDays size={16}/>导出已保存日程</button>}
          <button type="button" className="jp-danger" onClick={() => setConfirm(true)}><Trash2 size={15}/>删除记录</button>
        </div>}
        {confirm && <div role="alert"><p>仅删除看板中的这条记录和阶段历史，无法恢复。投递记录会保留。</p>
          <button type="button" disabled={busy} onClick={() => setConfirm(false)}>取消</button> <button type="button" className="jp-danger" disabled={busy} onClick={() => void save()}>确认删除</button></div>}
      </form>
      <div className="jp-stack"><Analysis key={JSON.stringify([analysisRevision, description])} description={description} resumeReady={resumeReady} go={go}/>
        {detail && <section className="jp-box"><h2>阶段记录</h2>{detail.events.map((event,i) => <p className="jp-line" key={i}>
          <span className={"jp-stage " + event.stage}>{STAGE_LABEL[event.stage]}</span><small>{new Date(event.createdAt).toLocaleString("zh-CN")}</small></p>)}</section>}
      </div>
    </div>
  </section>;
}
