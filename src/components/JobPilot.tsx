"use client";
import { allowNavigation } from "./edit-guard";
import { Dashboard, OpportunityEditor, SaveToBoard, Tracker } from "./Tracker";
import { listingLink } from "@/domain/links";
import { ResumeLibrary } from "./ResumeLibrary";
import { Report } from "./Report";
import { Operations } from "./Operations";
import { AccountTools, Billing } from "./Account";
import { Brand } from "./Brand";
import { buildApplicationEmail } from "@/domain/application-email";
import { Columns3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EMPTY_MATCH_FILTERS, activeMatchFilterCount, buildMatchesHref, filterMatchResults, paginateMatchResults, parseMatchView, type MatchFilters } from "@/domain/match-filters";
import {
  Home,
  Search,
  Send,
  User,
  ArrowLeft,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  SlidersHorizontal,
} from "lucide-react";
type State = any;
const labels: Record<string, string> = {
  name: "姓名",
  email: "邮箱",
  phone: "手机",
  city: "所在城市",
  education: "学历",
  school: "学校",
  major: "专业",
  graduationYear: "毕业年份",
  skills: "技能",
  summary: "经历摘要",
};
const statusText: any = {
  WAITING: "等待发送",
  PROCESSING: "处理中",
  SUCCESS: "邮件服务已接收",
  MANUAL_DONE: "已手动申请",
  FAILED: "失败",
  NEEDS_USER: "需要用户处理",
  CANCELLED: "已取消",
};
const popularCities = [
  "北京",
  "上海",
  "广州",
  "深圳",
  "天津",
  "重庆",
  "杭州",
  "南京",
  "苏州",
  "成都",
  "武汉",
  "西安",
  "长沙",
  "郑州",
  "合肥",
  "济南",
  "青岛",
  "厦门",
  "福州",
  "宁波",
  "无锡",
  "东莞",
  "佛山",
  "珠海",
  "中山",
  "惠州",
  "南昌",
  "昆明",
  "贵阳",
  "南宁",
  "海口",
  "太原",
  "石家庄",
  "沈阳",
  "大连",
  "长春",
  "哈尔滨",
  "兰州",
  "乌鲁木齐",
  "呼和浩特",
  "银川",
  "西宁",
  "拉萨",
];
class RequestFailure extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "RequestFailure";
  }
}
function visibleError(error: unknown, fallback = "操作失败，请稍后重试") {
  if (error instanceof RequestFailure) return `${error.message}（HTTP ${error.status}）`;
  if (error instanceof Error && error.message === "fetch failed")
    return "无法连接 JobPilot 服务，公网连接可能暂时中断，请稍后重试。";
  return error instanceof Error && error.message ? error.message : fallback;
}
async function request(url: string, opts?: RequestInit) {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(65000), cache: "no-store", ...opts });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new Error("请求超时，请刷新记录，确认结果后再重试。");
    if (error instanceof Error && error.message === "fetch failed")
      throw new Error("无法连接 JobPilot 服务，公网连接可能暂时中断，请稍后重试。");
    throw new Error("网络连接失败，请稍后重试。");
  }
  const text = await r.text();
  let d: any = {};
  try {
    d = text ? JSON.parse(text) : {};
  } catch {
    if (r.ok) throw new Error("服务返回了无法识别的响应");
    d = { error: "服务暂时不可用，请稍后重试" };
  }
  if (r.status === 401) {
    location.href = `/invite?next=${encodeURIComponent(location.pathname + location.search)}`;
    throw new Error("登录状态已失效");
  }
  if (!r.ok) throw new RequestFailure(d.error || "操作失败", r.status);
  return d;
}
export default function JobPilot() {
  const [state, setState] = useState<State>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [path, setPath] = useState("/"),
    [routeSearch, setRouteSearch] = useState(""),
    [startMatchSearch, setStartMatchSearch] = useState(false);
  const previousUrl = useRef("/");
  previousUrl.current = path + routeSearch;
  const loadSequence = useRef(0);
  const needsFullState = (target: string) => target !== "/" && target !== "/tracker" && !target.startsWith("/tracker/");
  const load = async (showSpinner = false, target = location.pathname) => {
    const sequence = ++loadSequence.current;
    try {
      if (showSpinner) setLoading(true);
      const data = await request(needsFullState(target) ? "/api/state?matchLimit=30" : "/api/state?view=overview");
      if (data.overview && needsFullState(location.pathname)) {
        if (sequence === loadSequence.current) void load(true);
        return;
      }
      if (sequence !== loadSequence.current) return;
      setState(data);
      setError("");
    } catch (e: any) {
      if (sequence === loadSequence.current) setError(e.message);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };
  const reload = () => load(false);
  useEffect(() => {
    setPath(location.pathname);
    setRouteSearch(location.search);
    void load(true);
    const onBack = () => {
      if (!allowNavigation()) {
        history.pushState(null, "", previousUrl.current);
        return;
      }
      setPath(location.pathname);
      setRouteSearch(location.search);
      if (needsFullState(location.pathname)) void load(true);
    };
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, []);
  const go = (href: string) => {
    if (!allowNavigation()) return;
    const target = new URL(href, location.origin);
    if (`${target.pathname}${target.search}` !== `${location.pathname}${location.search}`)
      history.pushState(null, "", `${target.pathname}${target.search}`);
    if (state?.overview && needsFullState(target.pathname)) void load(true, target.pathname);
    setPath(target.pathname);
    setRouteSearch(target.search);
    scrollTo({ top: 0, behavior: "instant" });
  };
  if (loading)
    return (
      <main className="center">
        <RefreshCw className="spin" />
        <p>正在载入账户数据…</p>
      </main>
    );
  if (error)
    return (
      <main className="center">
        <AlertCircle />
        <h1>暂时无法载入</h1>
        <p>{error}</p>
        <button onClick={() => load(true)}>重试</button>
      </main>
    );
  const currentPath = path;
  const onboarding = currentPath.startsWith("/onboarding");
  let view: React.ReactNode;
  if (currentPath === "/onboarding/resume")
    view = <ImprovedResumeUpload go={go} reload={reload} />;
  else if (currentPath === "/onboarding/confirm")
    view = <ResumeConfirm state={state} go={go} reload={reload} />;
  else if (currentPath === "/onboarding/preferences" && !state.services.catalog)
    view = <Empty title="本站未开放岗位匹配" action="打开看板" onClick={() => go("/tracker")}/>;
  else if (currentPath === "/onboarding/preferences")
    view = (
      <Preferences
        state={state}
        go={go}
        startSearch={(preference) => {
          setState((current: State) => ({ ...current, preference, run: null }));
          if (!state.resume?.confirmed) { go(state.resume ? "/onboarding/confirm" : "/onboarding/resume"); return; }
          if (!state.services?.catalog) { go("/tracker"); return; }
          setStartMatchSearch(true);
          go("/matches");
        }}
      />
    );
  else if (currentPath === "/tracker")
    view = <Tracker go={go} search={routeSearch} key={routeSearch}/>;
  else if (currentPath.startsWith("/tracker/"))
    view = <OpportunityEditor id={currentPath.split("/").pop()!} key={currentPath} resumeReady={!!state.resume?.confirmed} go={go} search={routeSearch}/>;
  else if (currentPath.startsWith("/matches") && !state.services?.catalog)
    view = <Empty title="本站未开放岗位推荐" text="可将你找到的职位添加到看板，对照简历并跟进。" action="添加职位" onClick={() => go("/tracker/new")}/>;
  else if (currentPath === "/matches")
    view = (
      <Matches
        state={state}
        setState={setState}
        reload={reload}
        go={go}
        routeSearch={routeSearch}
        autoStart={startMatchSearch}
        onAutoStartHandled={() => setStartMatchSearch(false)}
      />
    );
  else if (currentPath.startsWith("/matches/"))
    view = (
      <MatchDetail
        reload={reload}
        state={state}
        id={currentPath.split("/").pop()!}
        go={go}
        backHref={(() => {
          const candidate = new URLSearchParams(routeSearch).get("back") || "";
          return candidate.startsWith("/matches") ? candidate : "/matches";
        })()}
      />
    );
  else if (currentPath === "/applications/confirm")
    view = <ConfirmApplications state={state} go={go} reload={reload} />;
  else if (currentPath === "/applications")
    view = <Applications state={state} reload={reload} go={go} />;
  else if (currentPath === "/profile")
    view = <ConnectionSettings state={state} go={go} reload={reload} />;
  else view = <Dashboard state={state} go={go} />;
  return (
    <div className={onboarding ? "app onboarding" : "app"}>
      <header className="jp-app-head"><Brand href="/"/><div>
        <a href="/plans">功能与价格</a>
        <button type="button" onClick={() => go("/profile")} aria-label="账户设置"><User size={17}/>{state.user.email.split("@")[0].slice(0, 15)}</button>
      </div></header>
      {onboarding && <Progress path={currentPath} catalog={state.services.catalog} />}
      <main>{view}</main>
      {!onboarding && <Nav path={currentPath} go={go} catalog={state.services?.catalog} delivery={state.services?.delivery || (state.taskCount ?? state.tasks.length) > 0} />}
    </div>
  );
}
function Progress({ path, catalog }: { path: string; catalog: boolean }) {
  const total = catalog ? 3 : 2;
  const step = path.includes("resume") ? 1 : path.includes("confirm") ? 2 : total;
  return (
    <header className="progress">
      <b>{catalog ? "简历与匹配" : "简历管理"}</b>
      <span>第 {step} 步，共 {total} 步</span>
      <div>
        <i style={{ width: `${(step / total) * 100}%` }} />
      </div>
    </header>
  );
}
function ResumeConfirm({ state, go, reload }: { state: State; go: any; reload: any }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const v = state.resume?.versions?.[0];
  if (!v)
    return (
      <Empty
        title="还没有可确认的简历"
        action="返回上传"
        onClick={() => go("/onboarding/resume")}
      />
    );
  let parsed;
  try { parsed = JSON.parse(v.parsedJson); } catch { parsed = null; }
  if (!parsed || typeof parsed !== "object")
    return <Empty title="简历信息无法读取" action="重新上传" onClick={() => go("/onboarding/resume")}/>;
  return (
    <section>
      <Back onClick={() => go("/onboarding/resume")} />
      <div className="eyebrow">第 2 步</div>
      <h1>确认关键信息</h1>
      <p className="muted">请核对技能和经历摘要。修改只用于求职分析和准备材料，不会更改原始附件。</p>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const obj: any = {};
          Object.keys(labels).forEach((k) => (obj[k] = fd.get(k)));
          obj.graduationYear = Number(obj.graduationYear) || undefined;
          obj.skills = String(obj.skills || "")
            .split(/[，,]/)
            .map(value => value.trim())
            .filter(Boolean);
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await request("/api/resume/confirm", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ resumeId: state.resume.id, versionId: v.id, parsed: obj }),
            });
            await reload();
            go(state.services?.catalog ? "/onboarding/preferences" : "/tracker");
          } catch (error) {
            setError(visibleError(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        {Object.entries(labels).map(([k, l]) => (
          <label key={k}>
            {l}
            {!parsed[k] && <em>待补充</em>}
            {k === "summary" ? (
              <textarea name={k} rows={8} maxLength={10000} defaultValue={parsed[k]} />
            ) : (
              <input
                name={k}
                defaultValue={
                  Array.isArray(parsed[k]) ? parsed[k].join("，") : parsed[k]
                }
              />
            )}
          </label>
        ))}
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy} className="primary">{busy ? "正在保存…" : "确认简历信息"}</button>
      </form>
    </section>
  );
}
function Preferences({ state, go, startSearch }: { state: State; go: any; startSearch: (preference: Record<string, unknown>) => void }) {
  const previous = state.preference || {};
  const [busy, setBusy] = useState(false);
  const [searchError, setSearchError] = useState("");
  return (
    <section>
      <Back onClick={() => go("/onboarding/confirm")} />
      <div className="eyebrow">第 3 步</div>
      <h1>你想找什么工作？</h1>
      {previous.rawText && (
        <p className="muted">已填入上次的求职条件，可直接修改后重新匹配。</p>
      )}
      {busy && <p className="inline-notice" role="status">正在从岗位库匹配最新岗位，请稍候。</p>}
      {searchError && <p className="error" role="alert">{searchError} 请检查网络后重新提交。</p>}
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setSearchError("");
          const d = Object.fromEntries(new FormData(e.currentTarget));
          try {
            const saved = await request("/api/preferences", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(d),
            });
            startSearch(saved);
          } catch (x: any) {
            setSearchError(visibleError(x, "保存求职条件失败"));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          求职描述
          <textarea
            required
            minLength={5}
            maxLength={5000}
            name="rawText"
            defaultValue={previous.rawText || ""}
            placeholder="例如：想在深圳找通信与 AI 结合的现场研发岗位"
          />
        </label>
        <div className="two">
          <label>
            城市
            <input
              name="city"
              list="popular-cities"
              defaultValue={previous.city || ""}
              placeholder="留空不限，多城市用逗号分隔"
            />
            <datalist id="popular-cities">
              {popularCities.map((city) => (
                <option value={city} key={city} />
              ))}
            </datalist>
          </label>
          <label>
            工作方式
            <select name="workMode" defaultValue={previous.workMode || ""}>
              <option value="">不限</option>
              <option>现场</option>
              <option>混合</option>
              <option>远程</option>
            </select>
          </label>
        </div>
        <label>
          岗位方向
          <input
            name="jobType"
            defaultValue={previous.jobType || ""}
            placeholder="例如：算法工程师"
          />
        </label>
        <label>
          行业
          <input
            name="industry"
            defaultValue={previous.industry || ""}
            placeholder="例如：通信、人工智能"
          />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "正在匹配…" : "保存条件并查看岗位"}
        </button>
      </form>
    </section>
  );
}
function InlineActionError({
  title,
  message,
  solution,
  onRetry,
  busy = false,
}: {
  title: string;
  message: string;
  solution: string;
  onRetry?: () => void;
  busy?: boolean;
}) {
  return (
    <div className="inline-action-error" role="alert">
      <AlertCircle />
      <div>
        <b>{title}</b>
        <p>{message}</p>
        <small>{solution}</small>
      </div>
      {onRetry && (
        <button type="button" disabled={busy} onClick={onRetry}>
          <span className="loading-label">
            {busy && <RefreshCw className="spin" />}
            {busy ? "正在重试…" : "重试"}
          </span>
        </button>
      )}
    </div>
  );
}
function CatalogStatusNotice({ catalog }: { catalog: any }) {
  if (!catalog?.configured)
    return (
      <p className="error" role="status">
        岗位库正在等待管理员配置公开岗位数据源，当前不会临时联网搜索。
      </p>
    );
  const refreshed = catalog.lastRefreshAt
    ? new Date(catalog.lastRefreshAt).toLocaleString("zh-CN", { hour12: false })
    : "尚未完成首次更新";
  const failed = catalog.lastStatus === "failed" || catalog.lastStatus === "partial";
  return (
    <p className={failed ? "error" : "inline-notice"} role="status">
      岗位库 {catalog.freshJobCount ?? 0} 个最新岗位 · 最近更新：{refreshed} · 每 {catalog.refreshIntervalMinutes || 60} 分钟后台更新
      {failed ? " · 上次更新未全部完成，系统会继续重试" : ""}
    </p>
  );
}
function Matches({ state, setState, reload, go, routeSearch, autoStart, onAutoStartHandled }: {
  state: State; setState: any; reload: any; go: any; routeSearch: string;
  autoStart: boolean; onAutoStartHandled: () => void;
}) {
  const results = state.run?.results || [];
  const view = parseMatchView(routeSearch);
  const filteredResults = filterMatchResults(results, view.filters);
  const pagination = paginateMatchResults(filteredResults, view.page);
  const pageResults = pagination.items as any[];
  const selected = results.filter((item: any) => item.selected).length;
  const selectedOnPage = pageResults.filter((item: any) => item.selected).length;
  const allSelectedOnPage = pageResults.length > 0 && pageResults.every((item: any) => item.selected);
  const filterCount = activeMatchFilterCount(view.filters);
  const [busy, setBusy] = useState(autoStart);
  const autoStartRef = useRef(false);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [allPending, setAllPending] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(filterCount > 0);
  const [draftFilters, setDraftFilters] = useState<MatchFilters>(view.filters);
  const [confirmSearch, setConfirmSearch] = useState(false);
  const [preserved, setPreserved] = useState("");
  const [searchFailure, setSearchFailure] = useState("");
  const [selectionFailure, setSelectionFailure] = useState<
    | { kind: "one"; id: string; selected: boolean; message: string }
    | { kind: "all"; selected: boolean; clearAll?: boolean; message: string }
    | null
  >(null);
  const catalog = state.catalog || {};

  useEffect(() => {
    setDraftFilters(view.filters);
    if (activeMatchFilterCount(view.filters) > 0) setFiltersOpen(true);
  }, [routeSearch]);

  const patchOne = (resultId: string, next: boolean) => setState((current: any) => ({
    ...current,
    run: { ...current.run, results: (current.run?.results || []).map((item: any) => item.id === resultId ? { ...item, selected: next } : item) },
  }));
  const patchIds = (ids: string[], next: boolean) => setState((current: any) => ({
    ...current,
    run: { ...current.run, results: (current.run?.results || []).map((item: any) => ids.includes(item.id) ? { ...item, selected: next } : item) },
  }));

  const selectOne = async (resultId: string, next: boolean) => {
    const previous = !!results.find((item: any) => item.id === resultId)?.selected;
    setSelectionFailure(null);
    setPendingIds((current) => new Set(current).add(resultId));
    patchOne(resultId, next);
    try {
      await request("/api/matches/select", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: resultId, selected: next, visibleIds: pageResults.map((item: any) => item.id) }),
      });
    } catch (error) {
      patchOne(resultId, previous);
      setSelectionFailure({ kind: "one", id: resultId, selected: next, message: visibleError(error) });
    } finally {
      setPendingIds((current) => { const nextSet = new Set(current); nextSet.delete(resultId); return nextSet; });
    }
  };

  const selectPage = async (next: boolean) => {
    if (!pageResults.length) return;
    const ids = pageResults.map((item: any) => item.id);
    const previous = new Map(pageResults.map((item: any) => [item.id, !!item.selected]));
    setSelectionFailure(null); setAllPending(true); patchIds(ids, next);
    try {
      await request("/api/matches/select", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pageResults[0].id, all: next, visibleIds: ids }),
      });
    } catch (error) {
      setState((current: any) => ({
        ...current,
        run: { ...current.run, results: (current.run?.results || []).map((item: any) => previous.has(item.id) ? { ...item, selected: previous.get(item.id) } : item) },
      }));
      setSelectionFailure({ kind: "all", selected: next, message: visibleError(error) });
    } finally { setAllPending(false); }
  };

  const clearSelection = async () => {
    if (!results.length || !selected) return;
    const previous = new Map(results.map((item: any) => [item.id, !!item.selected]));
    setSelectionFailure(null); setAllPending(true); patchIds(results.map((item: any) => item.id), false);
    try {
      await request("/api/matches/select", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pageResults[0]?.id ?? results[0].id, clearAll: true, visibleIds: pageResults.length ? pageResults.map((item: any) => item.id) : [results[0].id] }),
      });
    } catch (error) {
      setState((current: any) => ({
        ...current,
        run: { ...current.run, results: (current.run?.results || []).map((item: any) => ({ ...item, selected: previous.get(item.id) ?? item.selected })) },
      }));
      setSelectionFailure({ kind: "all", selected: false, clearAll: true, message: visibleError(error) });
    } finally { setAllPending(false); }
  };

  const runSearch = async (includeSeen = false) => {
    setBusy(true); setSearchFailure("");
    try {
      const response = await request(includeSeen ? "/api/matches?includeSeen=1" : "/api/matches", { method: "POST" });
      setPreserved(response.preserved ? response.warning + " 已保留当前清单。" : "");
      await reload(); go("/matches"); setConfirmSearch(false);
    } catch (error) { setSearchFailure(visibleError(error, "重新匹配失败")); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!autoStart || autoStartRef.current) return;
    autoStartRef.current = true; onAutoStartHandled(); void runSearch(true);
  }, [autoStart, onAutoStartHandled]);

  return (
    <section className={selected ? "with-action" : ""}>
      <div className="page-head">
        <div><div className="eyebrow">来自后台岗位库</div><h1>匹配结果</h1></div>
        <button className="new-search" disabled={busy || allPending || pendingIds.size > 0 || !state.resume?.confirmed || !state.preference} onClick={() => setConfirmSearch(true)}>
          <RefreshCw className={busy ? "spin" : undefined} /> {busy ? "正在匹配" : "重新匹配"}
        </button>
      </div>
      <CatalogStatusNotice catalog={catalog} />
      {(!state.resume?.confirmed || !state.preference) && <div className="jp-box">
        <p>{!state.resume?.confirmed ? "确认简历后即可按技能匹配岗位。" : "填写求职偏好后即可开始匹配。"}</p>
        <button onClick={() => go(!state.resume?.confirmed ? state.resume ? "/onboarding/confirm" : "/onboarding/resume" : "/onboarding/preferences")}>
          {!state.resume?.confirmed ? state.resume ? "确认简历" : "上传简历" : "设置求职偏好"}</button>
      </div>}
      {preserved && <p role="status" className="inline-notice">{preserved}</p>}
      {confirmSearch && (
        <div className="search-confirm" role="alert">
          <div><b>根据最新岗位库重新匹配？</b><p>可只看新岗位，或重新查看尚未创建投递任务的岗位。有新结果时将替换本轮选择，已收藏职位会保留。</p></div>
          <div><button type="button" onClick={() => setConfirmSearch(false)}>取消</button><button type="button" disabled={busy} onClick={() => void runSearch(true)}>包含看过的</button><button className="primary" type="button" disabled={busy} onClick={() => void runSearch()}>只看新增</button></div>
        </div>
      )}
      {busy && results.length > 0 && <p className="inline-notice" role="status">正在从岗位库重新匹配；当前结果仍然保留。</p>}
      {!preserved && !busy && !state.run?.consumedAt && state.run?.searchWarning && <p className="inline-notice">{state.run.searchWarning}</p>}
      {searchFailure && <InlineActionError title="岗位库匹配失败" message={searchFailure} solution="请稍后重试；已有匹配结果不会被清除。" onRetry={() => void runSearch()} busy={busy} />}
      {selectionFailure && <InlineActionError title="岗位选择未保存" message={selectionFailure.message} solution="页面已恢复到保存前状态，可以直接重试。" onRetry={() => selectionFailure.kind === "one" ? void selectOne(selectionFailure.id, selectionFailure.selected) : selectionFailure.clearAll ? void clearSelection() : void selectPage(selectionFailure.selected)} busy={allPending || pendingIds.size > 0} />}

      {!state.resume?.confirmed || !state.preference ? null : busy && !results.length ? (
        <div className="empty" role="status" aria-live="polite"><RefreshCw className="spin" aria-hidden="true" /><h2>正在匹配岗位库</h2><p>正在根据已保存的求职条件读取最新岗位，请稍候。</p></div>
      ) : !results.length ? (
        <Empty title={state.run?.consumedAt ? "本轮岗位已处理完成" : "暂无新增岗位"}
          text="可以重新查看尚未投递的岗位，或把在其他网站找到的职位加入看板。"
          action="手动添加职位" onClick={() => go("/tracker/new")} />
      ) : (
        <>
          <div className="list-tools">
            <button disabled={allPending || pendingIds.size > 0 || !pageResults.length} onClick={() => void selectPage(!allSelectedOnPage)}><span className="loading-label">{allPending && <RefreshCw className="spin" />}{allPending ? "正在更新…" : allSelectedOnPage ? "取消本页全选" : "全选本页"}</span></button>
            <button onClick={() => setFiltersOpen((current) => !current)}><SlidersHorizontal /> 筛选当前结果{filterCount ? ` (${filterCount})` : ""}</button>
            {selected > 0 && <button disabled={allPending || pendingIds.size > 0} onClick={() => void clearSelection()}>清空全部选择</button>}
          </div>
          {filtersOpen && (
            <form className="match-filters" onSubmit={(event) => { event.preventDefault(); go(buildMatchesHref(draftFilters, 1)); }}>
              <label>关键词<input value={draftFilters.q} onChange={(event) => setDraftFilters({ ...draftFilters, q: event.target.value })} placeholder="岗位、公司或描述" /></label>
              <label>城市<input value={draftFilters.city} onChange={(event) => setDraftFilters({ ...draftFilters, city: event.target.value })} placeholder="例如：深圳" /></label>
              <label>工作方式<select value={draftFilters.workMode} onChange={(event) => setDraftFilters({ ...draftFilters, workMode: event.target.value })}><option value="">不限</option><option>现场</option><option>混合</option><option>远程</option></select></label>
              <label>行业<input value={draftFilters.industry} onChange={(event) => setDraftFilters({ ...draftFilters, industry: event.target.value })} placeholder="例如：人工智能" /></label>
              <label>匹配状态<select value={draftFilters.eligibility} onChange={(event) => setDraftFilters({ ...draftFilters, eligibility: event.target.value as MatchFilters["eligibility"] })}><option value="all">全部</option><option value="eligible">符合条件</option><option value="ineligible">条件不符</option></select></label>
              <label>申请方式<select value={draftFilters.application} onChange={(event) => setDraftFilters({ ...draftFilters, application: event.target.value as MatchFilters["application"] })}><option value="all">全部</option><option value="automatic">可自动投递</option><option value="manual">手动申请</option></select></label>
              <div className="match-filter-actions"><button type="button" onClick={() => { setDraftFilters(EMPTY_MATCH_FILTERS); go("/matches"); }}>清除筛选</button><button className="primary" type="submit">应用筛选</button></div>
            </form>
          )}
          <div className="result-summary"><span>共 {filteredResults.length} 个结果{filterCount ? `（原始 ${results.length} 个）` : ""}</span><span>{filteredResults.length ? `显示 ${pagination.start + 1}–${pagination.end}` : "没有符合条件的岗位"}</span></div>
          {!filteredResults.length ? (
            <Empty title="没有符合筛选条件的岗位" text="这些筛选只作用于当前匹配结果，不会触发联网搜索。" action="清除筛选" onClick={() => go("/matches")} />
          ) : (
            <div className="job-list">{pageResults.map((result: any) => <JobRow key={result.id} r={result} pending={allPending || pendingIds.has(result.id)} onSelect={selectOne} go={go} backHref={buildMatchesHref(view.filters, pagination.page)} />)}</div>
          )}
          {filteredResults.length > 0 && pagination.totalPages > 1 && (
            <nav className="pagination" aria-label="匹配结果分页"><button disabled={pagination.page === 1} onClick={() => go(buildMatchesHref(view.filters, pagination.page - 1))}>上一页</button><span>第 {pagination.page} / {pagination.totalPages} 页</span><button disabled={pagination.page === pagination.totalPages} onClick={() => go(buildMatchesHref(view.filters, pagination.page + 1))}>下一页</button></nav>
          )}
        </>
      )}
      {selected > 0 && <div className="bulk"><span>已选 <b>{selected}</b> 个职位{selected > selectedOnPage ? `（本页外 ${selected - selectedOnPage} 个）` : ""}</span><button disabled={busy || allPending || pendingIds.size > 0} onClick={() => go("/applications/confirm")}>检查并投递 <ChevronRight /></button></div>}
    </section>
  );
}
function JobRow({
  r,
  pending,
  onSelect,
  go,
  backHref,
}: {
  r: any;
  pending: boolean;
  onSelect: (id: string, selected: boolean) => Promise<void>;
  go: any;
  backHref: string;
}) {
  const reasons = JSON.parse(r.reasonsJson);
  const mismatch = JSON.parse(r.mismatchJson);
  const canAutoEmail =
    r.job.applicationType === "verified_email" &&
    !!r.job.applicationEmail &&
    !!r.job.source?.verified;
  return (
    <article className={!r.eligible ? "job excluded" : "job"}>
      <label className="check" aria-label={`选择 ${r.job.title}`}>
        <input
          type="checkbox"
          checked={r.selected}
          disabled={pending}
          onChange={(e) => void onSelect(r.id, e.target.checked)}
        />
        <span />
        {pending && <RefreshCw className="selection-spinner spin" aria-label="正在保存选择" />}
      </label>
      <button className="job-main" onClick={() => go(`/matches/${r.id}?back=${encodeURIComponent(backHref)}`)}>
        <div className="job-top">
          <div>
            <h2>{r.job.title}</h2>
            <p>
              {r.job.company} · {r.job.city}
            </p>
          </div>
          <strong className="score">{r.score}</strong>
        </div>
        <p className="evidence">{mismatch[0] || reasons.find((reason: string) => !reason.startsWith("城市匹配")) || reasons[0] || "信息待确认"}</p>
        <small>
          {!r.eligible ? "条件不符，仍可手动选择 · " : ""}
          {canAutoEmail
            ? "公开招聘邮箱可自动投递"
            : r.job.applicationType === "verified_email"
              ? "公开邮箱待页面核验，不会自动投递"
              : "申请入口手动投递"} ·{" "}
          {r.job.source.name} ·{" "}
          {r.job.source.verified ? "来源已核验" : "来源待核验"}
        </small>
      </button>
    </article>
  );
}
function MatchDetail({ state, id, go, backHref, reload }: { state: State; id: string; go: any; backHref: string; reload: () => Promise<void> }) {
  const r = state.run?.results?.find((x: any) => x.id === id);
  if (!r)
    return (
      <Empty
        title="职位不存在"
        action="返回匹配"
        onClick={() => go(backHref)}
      /> 
    );
  const sourceEvidence = r.job.sourceEvidence as
    | { checkedAt?: string; excerpt?: string; reason?: string }
    | null
    | undefined;
  const sourceVerified = !!r.job.source?.verified;
  const canAutoEmail =
    r.job.applicationType === "verified_email" &&
    !!r.job.applicationEmail &&
    sourceVerified;
  const groups = [
    ["主要匹配点", r.reasonsJson],
    ["不匹配", r.mismatchJson],
    ["未知信息", r.unknownJson],
    ["风险", r.risksJson],
  ];
  return (
    <section>
      <Back onClick={() => go(backHref)} />
      <div className="detail-head">
        <div>
          <h1>{r.job.title}</h1>
          <p>
            {r.job.company} · {r.job.city} · {r.job.workMode || "工作方式未知"}
          </p>
        </div>
        <strong className="score large">{r.score}</strong>
      </div>
      <SaveToBoard source={{ resultId: r.id }} go={go}/>
      <Report key={r.id} resultId={r.id} reload={reload}/>
      <div className="detail-group"><h2>职位描述</h2><p className="jp-description">{r.job.description}</p></div>
      {groups.map(([title, json]) => (
        <div className="detail-group" key={title}>
          <h2>{title}</h2>
          {JSON.parse(json).length ? (
            <ul>
              {JSON.parse(json).map((x: string) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">无已确认信息</p>
          )}
        </div>
      ))}
      <div className="detail-group">
        <h2>来源和申请方式</h2>
        <p>
          {r.job.source.name} · {sourceVerified ? "已核验" : "待核验"}
        </p>
        {canAutoEmail ? (
          <p>公开招聘邮箱：{r.job.applicationEmail}（确认后可自动邮件投递）</p>
        ) : r.job.applicationType === "verified_email" && r.job.applicationEmail ? (
          <p className="muted">
            已发现公开邮箱线索，但页面尚未完成独立核验；系统不会自动发送邮件。请先查看官方页面后自行决定。
          </p>
        ) : (
          <p className="muted">
            该岗位未提供可直接投递的招聘邮箱，请通过其申请入口手动投递；系统不会自动发送邮件。
          </p>
        )}
        {sourceEvidence?.checkedAt && (
          <p className="muted">最近页面核验：{sourceEvidence.checkedAt.replace("T", " ").slice(0, 16)}</p>
        )}
        {sourceEvidence?.excerpt && <p className="evidence source-excerpt">页面证据摘录：{sourceEvidence.excerpt}</p>}
        {!sourceVerified && sourceEvidence?.reason && <p className="muted">核验说明：{sourceEvidence.reason}</p>}
        {!listingLink(r.job.applicationUrl) ? (
          <p className="muted">申请链接不可用，请核对原始招聘信息。</p>
        ) : (
          <a href={listingLink(r.job.applicationUrl) ?? undefined} target="_blank" rel="noreferrer">
            查看官方申请入口 <ExternalLink />
          </a>
        )}
      </div>
    </section>
  );
}
function MessagePreview({ state, job }: { state: State; job: { company: string; title: string } }) {
  const parsed = state.resume?.versions?.[0]?.parsedJson;
  if (!parsed) return null;
  let mail;
  try { mail = buildApplicationEmail(JSON.parse(parsed), job); }
  catch { return <p role="alert">简历数据异常，请重新确认后再发送。</p>; }
  return <details className="jp-mail"><summary>查看邮件与附件</summary>
    <p><b>{mail.subject}</b></p>
    {state.emailSender?.kind === "resend" && <p>平台会在正文开头注明你的登录邮箱，并密送给你。</p>}
    <p className="jp-description">{mail.text}</p><p>附件 · {state.resume.fileName}</p>
  </details>;
}

function ConfirmApplications({ state, go, reload }: { state: State; go: any; reload: any }) {
  const chosen = state.run?.results?.filter((x: any) => x.selected) || [];
  const needsMatch = !state.resume?.confirmed || state.run?.resumeVersionId !== state.resume.currentVersionId;
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, creating: false });
  const [sendFailure, setSendFailure] = useState("");
  const [share, setShare] = useState(false);
  const sendsEmail = state.emailSender?.ready && chosen.some((result: any) =>
    result.job.applicationType === "verified_email" && result.job.applicationEmail && result.job.source?.verified);
  if (needsMatch && chosen.length)
    return <Empty title="请先确认当前简历并重新匹配" action="返回首页" onClick={() => go("/")} />;
  const sendApplications = async () => {
    if (sending || (sendsEmail && !share)) return;
    setSending(true);
    setSendFailure("");
    setProgress({ current: 0, total: 0, creating: true });
    try {
      const created = await request("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeVersionId: state.resume.currentVersionId,
          confirmations: chosen.map((result: any) => result.confirmationId),
        }),
      });
      const taskIds = state.emailSender?.ready && Array.isArray(created.taskIds)
        ? created.taskIds.filter((taskId: unknown): taskId is string => typeof taskId === "string")
        : [];
      setProgress({ current: 0, total: taskIds.length, creating: false });
      for (let index = 0; index < taskIds.length; index += 1) {
        setProgress({ current: index + 1, total: taskIds.length, creating: false });
        const processed = await request("/api/applications/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: taskIds[index], confirmed: true }),
        });
        if (!processed.ok) throw new Error(processed.error || "投递未完成，请查看记录");
      }
      await reload();
      go("/applications");
    } catch (error) {
      setShare(false);
      setSendFailure(visibleError(error, "投递任务处理失败"));
      await reload();
    } finally {
      setSending(false);
    }
  };
  return (
    <section>
      <Back onClick={() => go("/matches")} />
      <div className="eyebrow">最终确认</div>
      <h1>检查投递清单</h1>
      <p className="muted">
        {!chosen.length ? "选择后可在这里核对申请方式和简历。" : !chosen.some((r: any) => r.job.applicationType === "verified_email" && r.job.source?.verified) ? "这批岗位需要手动申请，确认后请在投递记录中打开招聘入口。" : state.emailSender?.ready ? "确认后，邮件岗位会逐个发送。手动申请岗位请在投递记录中打开招聘入口。" : "当前邮件服务不可用。确认后仅创建任务，请在投递记录中继续处理。"}
      </p>
      {sendFailure && (
        <InlineActionError
          title="投递没有全部完成"
          message={sendFailure}
          solution="请核对最新清单。已创建的任务可在投递记录中继续处理。"
          onRetry={() => chosen.length ? void reload() : go("/applications")}
          busy={sending}
        />
      )}
      {chosen.map((r: any) => (
        <div className="check-row" key={r.id}>
          <CheckCircle2 />
          <div>
            <b>{r.job.title}</b>
            <p>
              {r.job.company} · {r.job.city} ·{" "}
              {r.job.applicationType === "verified_email" && r.job.source?.verified
                ? `公开招聘邮箱投递（${r.job.applicationEmail}）`
                : r.job.applicationType === "verified_email"
                  ? "公开邮箱待页面核验，不会自动发送"
                : r.job.applicationType === "mock"
                  ? "模拟投递"
                  : "手动申请入口"}
            </p>
            {r.job.applicationType === "verified_email" && r.job.source?.verified && r.job.applicationEmail &&
              <MessagePreview state={state} job={r.job}/>}
          </div>
        </div>
      ))}
      <div className="check-row">
        <CheckCircle2 />
        <div>
          <b>简历版本</b>
          <p>{state.resume?.confirmed ? state.resume.fileName + " · 已确认" : "尚未确认简历"}</p>
        </div>
      </div>
      {sendsEmail && <label className="jp-consent jp-sharing">
        <input type="checkbox" checked={share} disabled={sending} onChange={e => setShare(e.target.checked)}/>
        <span>我已核对收件人和原始附件，同意通过 {state.emailSender.kind === "resend" ? "Resend 代发并密送给我" : "Gmail 发送"}，向清单中的招聘邮箱提供简历和联系方式。<a href="/privacy" target="_blank">隐私说明</a></span>
      </label>}
      {chosen.length ? (
        <button
          className="primary"
          disabled={sending || (sendsEmail && !share)}
          onClick={() => void sendApplications()}
        >
          <span className="loading-label" aria-live="polite">
            {sending && <RefreshCw className="spin" />}
            {progress.creating
              ? "正在建立投递任务…"
              : sending && progress.total > 0
                ? `正在发送 ${progress.current}/${progress.total}…`
                : sendsEmail ? "最终确认并开始投递" : "确认创建任务"}
          </span>
        </button>
      ) : (
        <Empty
          title="还没有勾选职位"
          action="返回选择"
          onClick={() => go("/matches")}
        />
      )}
    </section>
  );
}
function failureHint(t: any): string {
  const emailNeedsFix = t.adapter === "email" && ["FAILED", "NEEDS_USER"].includes(t.status);
  if (emailNeedsFix) {
    if (t.errorCode === "JOB_UNAVAILABLE") return "请在官方页面确认岗位是否仍在招聘。";
    if (t.errorCode === "RECIPIENT_CHANGED") return "请核对官方招聘邮箱，再决定是否使用指定邮箱投递。";
    const s = String(t.errorSummary || "");
    if (t.errorCode === "DELIVERY_UNKNOWN" || /状态未知/.test(s))
      return "请求超时不代表一定没发出。请先检查 Gmail“已发送”或登录邮箱中的密送副本，确认没有邮件后再重试，避免重复投递。";
    if (/平台代发|Resend/i.test(s))
      return "平台代发服务暂时不可用，请稍后重试；如果持续失败，请联系站点管理员。其他邮箱不需要自行设置。";
    if (/Google|Gmail|授权|过期|401|invalid_grant/i.test(s))
      return "Gmail 授权可能已过期。到「我的 → 发信方式」重新连接 Gmail，再点下方「重试发送」。";
    if (/403|额度|quota|limit|rate/i.test(s))
      return "可能触发了发信频率或额度限制。请过几分钟再点「重试发送」。";
    return "请先查看上方失败原因，再稍后重试。Gmail 用户可重新连接 Gmail；其他邮箱由平台代发，无需自行配置。";
  }
  if (
    t.status === "NEEDS_USER" &&
    t.adapter === "manual" &&
    t.applicationType === "verified_email" &&
    !t.sourceVerified
  )
    return "该岗位的招聘页面尚未完成独立核验，系统不会自动发送。请查看官方页面后自行决定是否申请。";
  if (t.status === "NEEDS_USER" && t.adapter === "manual" && !t.applicationUrl) return "申请入口已暂停，请核实最新招聘信息。";
  if (t.status === "NEEDS_USER" && t.adapter === "manual")
    return "该岗位没有公开投递邮箱，点上方「打开官方申请入口」到官网手动投递。";
  return "";
}
function Applications({ state, reload, go }: { state: State; reload: any; go: (path: string) => void }) {
  const [taskQuery, setTaskQuery] = useState("");
  const [taskLimit, setTaskLimit] = useState(30);
  const [taskStatus, setTaskStatus] = useState("");
  const [taskBusy, setTaskBusy] = useState<string | null>(null);
  useEffect(() => setTaskLimit(30), [taskQuery, taskStatus]);
  const [taskFailure, setTaskFailure] = useState<{ id: string; message: string } | null>(null);
  const [manualTo, setManualTo] = useState("");
  const [manualCompany, setManualCompany] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualConfirmation, setManualConfirmation] = useState<{
    to: string;
    resumeVersionId: string;
    fileName: string;
    company: string;
    title: string;
  } | null>(null);
  const [manualFeedback, setManualFeedback] = useState<{
    kind: "ok" | "error" | "notice";
    message: string;
  } | null>(null);
  const filteredTasks = state.tasks.filter((t: any) =>
    (!taskStatus || taskStatus === t.status) &&
    [t.jobTitle, t.company, t.recipientEmail, t.manualRecipientEmail].join(" ").toLowerCase().includes(taskQuery.trim().toLowerCase()));
  const openManualConfirmation = () => {
    if (!state.emailSender?.ready) { setManualFeedback({ kind: "error", message: "发信通道尚未就绪，请先在「我的」核对发信方式。" }); return; }
    if (!state.resume?.confirmed || !state.resume.currentVersionId) {
      setManualFeedback({ kind: "error", message: "请先确认当前简历。" });
      return;
    }
    const to = manualTo.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      setManualFeedback({ kind: "error", message: "请填写有效的收件邮箱。" });
      return;
    }
    setManualFeedback(null);
    setManualConfirmation({
      to,
      resumeVersionId: state.resume.currentVersionId,
      fileName: state.resume.fileName,
      company: manualCompany.trim(),
      title: manualTitle.trim(),
    });
  };
  const confirmManualSend = async () => {
    const draft = manualConfirmation;
    if (!draft) return;
    setManualBusy(true);
    setManualFeedback(null);
    try {
      const res = await request("/api/applications/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, confirmed: true }),
      });
      await reload();
      setManualConfirmation(null);
      if (res?.status === "SUCCESS") {
        setManualFeedback({
          kind: "ok",
          message: res.created
            ? "邮件服务已接收投递请求，投递记录已更新。"
            : "相同内容已有成功记录，本次未重复发送。",
        });
        setManualTo("");
        setManualCompany("");
        setManualTitle("");
      } else {
        setManualFeedback({
          kind: "notice",
          message: res.created
            ? `投递任务已创建，但尚未发送成功：${res.error || "请在下方投递记录中查看原因后重试。"}`
            : res.error || "相同内容已有投递任务，请在下方投递记录中查看或继续发送。",
        });
      }
    } catch (error) {
      setManualConfirmation(null);
      setManualFeedback({ kind: "error", message: visibleError(error, "手动投递失败") });
    } finally {
      setManualBusy(false);
    }
  };
  const processTask = async (task: any, retryFirst: boolean) => {
    if (taskBusy) return;
    if (task.adapter === "email" && !window.confirm("确认向 " + (task.manualRecipientEmail || task.recipientEmail || "原收件人") +
      " 发送任务中的简历《" + (task.resumeName || "原始附件") + "》和联系方式？")) return;
    setTaskBusy(task.id);
    setTaskFailure(null);
    try {
      if (retryFirst) {
        if (task.errorCode === "DELIVERY_UNKNOWN" && !window.confirm("上次请求可能已发出。请先检查已发送邮件或密送副本。确认仍要重试吗？")) return;
        await request("/api/applications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: task.id, action: "retry", acknowledgedUnknown: task.errorCode === "DELIVERY_UNKNOWN" }),
        });
      }
      const result = await request("/api/applications/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, confirmed: true }),
      });
      await reload();
      if (result?.ok === false)
        setTaskFailure({ id: task.id, message: result.error || "发送仍未成功，请查看任务原因。" });
    } catch (error) {
      setTaskFailure({ id: task.id, message: visibleError(error, "任务处理失败") });
      await reload();
    } finally {
      setTaskBusy(null);
    }
  };
  const changeTask = async (task: any, action: "manual" | "cancel" | "completed" | "reopen") => {
    if (taskBusy) return;
    if (action === "completed" && !window.confirm("确认已自行申请该职位？本次操作只记录进度，不会发送邮件。")) return;
    setTaskBusy(task.id);
    setTaskFailure(null);
    try {
      await request("/api/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, action }),
      });
      await reload();
    } catch (error) {
      setTaskFailure({ id: task.id, message: visibleError(error, "任务状态更新失败") });
    } finally {
      setTaskBusy(null);
    }
  };
  return (
    <section>
      <h1>投递记录</h1>
      {state.services?.delivery ? <p className="muted">
        Gmail 投递会保存在“已发送”中，平台代发成功后会把完整邮件密送到你的登录邮箱。
      </p> : <p className="muted">本站未开放邮件投递。既有记录仍可查阅。</p>}
      {state.services?.delivery && <details className="usage-detail">
        <summary>手动发送简历到指定邮箱</summary>
        <p className="muted">直接把简历发到指定的 HR / 招聘邮箱。企业回复会回到你的登录邮箱；平台代发时，你也会收到密送副本。</p>
        <div className="form-grid">
          <label>
            收件邮箱
            <input type="email" maxLength={254} placeholder="hr@company.com" value={manualTo} onChange={(e) => setManualTo(e.target.value)} />
          </label>
          <div className="two">
            <label>
              公司（选填）
              <input maxLength={160} value={manualCompany} onChange={(e) => setManualCompany(e.target.value)} placeholder="公司名称" />
            </label>
            <label>
              岗位（选填）
              <input maxLength={160} value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} placeholder="岗位名称" />
            </label>
          </div>
          <button className="primary" type="button" disabled={manualBusy} onClick={openManualConfirmation}>
            <span className="loading-label">
              {manualBusy && <RefreshCw className="spin" />}
              {manualBusy ? "正在提交…" : "发送简历"}
            </span>
          </button>
          {manualConfirmation && (
            <div className="manual-confirm" role="alertdialog" aria-modal="true" aria-label="确认手动投递">
              <b>确认发送简历</b>
              <p>将向 <strong>{manualConfirmation.to}</strong> 发送简历《{manualConfirmation.fileName}》，并创建可追溯的投递记录。</p>
              <p>确认即同意通过 {state.emailSender?.kind === "resend" ? "Resend 代发并密送给你" : "Gmail 发送"}，向该邮箱提供原始附件和联系方式。</p>
              <MessagePreview state={state} job={manualConfirmation}/>
              <div className="manual-confirm-actions">
                <button type="button" disabled={manualBusy} onClick={() => setManualConfirmation(null)}>取消</button>
                <button className="primary" type="button" disabled={manualBusy} onClick={() => void confirmManualSend()}>
                  <span className="loading-label">
                    {manualBusy && <RefreshCw className="spin" />}
                    {manualBusy ? "正在提交…" : "确认发送"}
                  </span>
                </button>
              </div>
            </div>
          )}
          {manualFeedback?.kind === "ok" && <p className="inline-success" role="status">{manualFeedback.message}</p>}
          {manualFeedback?.kind === "notice" && <p className="inline-notice" role="status">{manualFeedback.message}</p>}
          {manualFeedback?.kind === "error" && (
            <InlineActionError
              title="手动投递失败"
              message={manualFeedback.message}
              solution="请核对收件邮箱和发信连接后重试；失败时不会显示为成功。"
              onRetry={openManualConfirmation}
              busy={manualBusy}
            />
          )}
        </div>
      </details>}
      {!state.tasks.length ? (
        <Empty
          title="暂无投递记录"
          text="从匹配结果中勾选职位后，在确认页进入队列。"
        />
      ) : (
        <div className="task-list">
          <div className="jp-tools">
            <label><Search size={17}/><input type="search" value={taskQuery} onChange={e => setTaskQuery(e.target.value)} placeholder="搜索公司、职位或收件人" aria-label="搜索投递记录"/></label>
            <select value={taskStatus} onChange={e => setTaskStatus(e.target.value)} aria-label="投递状态">
              <option value="">全部状态 · {state.tasks.length}</option>
              {Object.keys(statusText).map(s => <option key={s} value={s}>{statusText[s]}</option>)}
            </select>
          </div>
          {!filteredTasks.length && <p role="status">没有符合筛选条件的投递记录。</p>}
          {filteredTasks.slice(0, taskLimit).map((t: any) => (
            <article className="task" key={t.id}>
              <div>
                <b>{t.jobTitle || `任务 ${t.id.slice(-6)}`}</b>
                <span className={`status ${t.status.toLowerCase()}`}>
                  {t.adapter === "mock" ? "历史模拟记录" : statusText[t.status]}
                </span>
              </div>
              <p>
                {t.company && `${t.company} · `}
                {t.manualRecipientEmail
                  ? "用户确认的指定邮箱投递"
                  : t.adapter === "email"
                    ? "公开招聘邮箱投递"
                  : t.adapter === "mock"
                    ? "模拟投递"
                    : "需要在官方入口手动申请"}
              </p>
              <p>
                {t.status === "MANUAL_DONE" ? "你已记录自行申请。此标记不代表招聘方或邮件服务已确认收件。" :
                  t.adapter === "mock" ? "历史演示任务，无真实邮件回执。" : t.errorSummary || t.history.at(-1)?.reason || "状态已更新"}
              </p>
              <details className="jp-mail"><summary>处理历史 · {t.history.length}</summary>
                {t.history.map((event: any) => <p key={event.id}>{new Date(event.createdAt).toLocaleString("zh-CN")} · {event.reason}</p>)}
              </details>
              {t.status === "SUCCESS" && t.adapter === "email" && t.providerReference && (
                <p className="task-hint">邮件服务回执已保存；“成功”表示服务已接收请求，不代表对方已阅读或回复。</p>
              )}
              {t.resumeName && <p>投递简历 · {t.resumeName}</p>}
              {(t.manualRecipientEmail || t.recipientEmail) && <p>收件人 · {t.manualRecipientEmail || t.recipientEmail}</p>}
              <SaveToBoard source={{ taskId: t.id }} go={go}/>
              {failureHint(t) && <p className="task-hint">{failureHint(t)}</p>}
              {taskFailure?.id === t.id && (
                <InlineActionError
                  title="任务处理失败"
                  message={taskFailure?.message || "任务处理失败"}
                  solution="任务状态已保留。请先按上方提示检查，再决定是否重试。"
                  onRetry={() => void reload()}
                  busy={taskBusy === t.id}
                />
              )}
              {(t.adapter === "manual" || t.status === "NEEDS_USER") && listingLink(t.applicationUrl) && (
                <a href={listingLink(t.applicationUrl) ?? undefined} target="_blank" rel="noreferrer">
                  打开官方申请入口
                </a>
              )}
              {t.adapter !== "mock" && ["NEEDS_USER", "MANUAL_DONE"].includes(t.status) && (
                <div className="task-actions">
                  <button disabled={!!taskBusy} onClick={() => void changeTask(t, t.status === "MANUAL_DONE" ? "reopen" : "completed")}>
                    {t.status === "MANUAL_DONE" ? "撤销手动标记" : "标记已手动申请"}
                  </button>
                </div>
              )}
              {(["WAITING", "PROCESSING", "FAILED"].includes(t.status) || (t.adapter === "email" && t.status === "NEEDS_USER")) && (
                <div className="task-actions">
                  {state.services?.delivery && t.status === "WAITING" && t.adapter === "email" && (
                    <button
                      className="retry"
                      disabled={!!taskBusy}
                      onClick={() => void processTask(t, false)}
                    >
                      <span className="loading-label">
                        {taskBusy === t.id && <RefreshCw className="spin" />}
                        {taskBusy === t.id ? "正在发送…" : "继续发送"}
                      </span>
                    </button>
                  )}
                  {state.services?.delivery && t.adapter === "email" && !["JOB_UNAVAILABLE", "RECIPIENT_CHANGED"].includes(t.errorCode) && ["FAILED", "NEEDS_USER"].includes(t.status) && (
                    <button
                      className="retry"
                      disabled={!!taskBusy}
                      onClick={() => void processTask(t, true)}
                    >
                      <span className="loading-label">
                        {taskBusy === t.id && <RefreshCw className="spin" />}
                        {taskBusy === t.id ? "正在重试…" : "重试发送"}
                      </span>
                    </button>
                  )}
                  {t.status === "WAITING" && <button disabled={!!taskBusy} onClick={() => void changeTask(t, "cancel")}>取消投递</button>}
                  {t.status === "PROCESSING" && (
                    <button type="button" disabled>
                      <span className="loading-label"><RefreshCw className="spin" />正在处理中…</span>
                    </button>
                  )}
                  {["FAILED", "WAITING"].includes(t.status) && (
                    <button
                      disabled={!!taskBusy}
                      onClick={() => void changeTask(t, "manual")}
                    >
                      转为手动处理
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
          {filteredTasks.length > taskLimit && <button className="jp-outline" onClick={() => setTaskLimit(n => n + 30)}>
            查看更多投递 · 余 {filteredTasks.length - taskLimit} 条
          </button>}
        </div>
      )}
    </section>
  );
}
function Nav({ path, go, catalog, delivery }: { path: string; go: (path: string) => void; catalog: boolean; delivery: boolean }) {
  const items = [
    [/^\/$/, "/", Home, "首页"],
    [/^\/matches/, "/matches", Search, "匹配"],
    [/^\/tracker/, "/tracker", Columns3, "看板"],
    [/^\/applications/, "/applications", Send, "投递"],
    [/^\/profile/, "/profile", User, "我的"],
  ].filter(([, to]) => (to !== "/matches" || catalog) && (to !== "/applications" || delivery || catalog)) as any[];
  return (
    <nav className="bottom-nav" style={{ gridTemplateColumns: "repeat(" + items.length + ",minmax(0,1fr))" }}>
      {items.map(([re, to, Icon, label]) => (
        <a
          key={to}
          aria-current={re.test(path) ? "page" : undefined}
          className={re.test(path) ? "active" : ""}
          href={to}
          onClick={(event) => {
            event.preventDefault();
            go(to);
          }}
        >
          <Icon />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
function Back({ onClick }: { onClick: () => void }) {
  return (
    <button className="back" onClick={onClick}>
      <ArrowLeft /> 返回
    </button>
  );
}
function Empty({
  title,
  text,
  action,
  onClick,
}: {
  title: string;
  text?: string;
  action?: string;
  onClick?: () => void;
}) {
  return (
    <div className="empty">
      <AlertCircle />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action && <button onClick={onClick}>{action}</button>}
    </div>
  );
}

function ImprovedResumeUpload({ go, reload }: { go: (path: string) => void; reload: any }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [fileName, setFileName] = useState("");
  return (
    <section>
      <div className="eyebrow">第 1 步</div>
      <h1>上传你的简历</h1>
      <p className="muted">点击上传后，简历会保存在服务器，并用于解析和岗位匹配。请移除证件号码等不必要的信息。<a href="/privacy" target="_blank">了解数据处理方式</a></p>
      <p className="muted">
        支持可复制文字的 PDF、DOCX 或 TXT，文件不超过 5MB。
      </p>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
          await request("/api/resume", {
            method: "POST",
            body: new FormData(event.currentTarget),
          });
          await reload();
          go("/onboarding/confirm");
          } catch (reason: any) {
            setError(reason.message);
            setBusy(false);
          }
        }}
      >
        <label className="upload">
          <input
            required
            name="file"
            type="file"
            accept=".pdf,.docx,.txt"
            onChange={(event) => {
              const file = event.target.files?.[0];
              const invalid = file && (file.size > 5 * 1024 * 1024 || !/\.(pdf|docx|txt)$/i.test(file.name));
              setError(invalid ? "请选择 5MB 以内的 PDF、DOCX 或 TXT 文件" : "");
              setFileName(invalid ? "" : file?.name || "");
              if (invalid) event.target.value = "";
            }}
          />
          <strong>{fileName || "选择简历文件"}</strong>
          <span>
            {fileName ? "已选择，点击下方按钮开始解析" : "上传后由 JobPilot 服务器保存和解析"}
          </span>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy || !fileName}>
          {busy ? "正在提取和解析…" : "上传并解析"}
        </button>
      </form>
    </section>
  );
}

function ConnectionSettings({ state, go, reload }: { state: State; go: any; reload: () => Promise<void> }) {
  const sender = state.emailSender || {};
  const catalog = state.catalog || {};
  const [logoutError, setLogoutError] = useState("");
  const [binding, setBinding] = useState("");
  const [generating, setGenerating] = useState(false);
  useEffect(() => {
    if (!binding) return;
    const timer = setTimeout(() => setBinding(""), 300_000);
    return () => clearTimeout(timer);
  }, [binding]);
  return (
    <section>
      <h1>我的</h1>
      <div className="detail-group">
        <h2>账户</h2>
        <p>{state.user.email}</p>
        <button
          type="button"
          onClick={async () => {
            try {
              const response = await fetch("/api/invite", { method: "DELETE" });
              if (response.ok || response.status === 401) { location.replace("/welcome"); return; }
            } catch { /* Preserve the session on network failure. */ }
            setLogoutError("退出失败，请检查网络后重试。");
          }}
        >
          退出登录
        </button>
        {logoutError && <p role="alert">{logoutError}</p>}
        <p className="muted">
          使用邮箱验证码或已验证的 Google 账户登录。
        </p>
      </div>
      {state.operatorAccess && <Operations/>}
      <Billing/>
      <AccountTools email={state.user.email}/>
      {state.wechatConfigured && <div className="detail-group">
        <h2>微信小程序</h2>
        <p className="muted">首次绑定时，将一次性绑定码复制到你自己的小程序。5 分钟内有效，重新生成后旧码失效。</p>
        <button type="button" disabled={generating} onClick={async () => {
          setGenerating(true);
          setBinding("");
          try {
            const data = await request("/api/miniapp/binding", { method: "POST", headers: { "X-JobPilot-Action": "bind" } });
            setBinding(data.code);
          } catch (error) {
            setBinding(visibleError(error));
          } finally {
            setGenerating(false);
          }
        }}>{generating ? "正在生成…" : "生成绑定码"}</button>
        {binding && <p role="status"><code className="binding-code">{binding}</code></p>}
      </div>}
      <div className="detail-group">
        <h2>当前简历</h2>
        <p>{state.resume?.fileName || "尚未上传"}</p>
        <ResumeLibrary reloadState={reload}/>
        <button type="button" onClick={() => go("/onboarding/resume")}>
          {state.resume ? "上传新简历" : "上传简历"}
        </button>
        {state.resume && (
          <p className="muted">
            上传后请确认新简历，或在上方切回已确认的版本。已有投递仍使用原附件。
          </p>
        )}
      </div>
      {state.services?.catalog && <div className="detail-group">
        <h2>岗位库</h2>
        <p className="muted">
          岗位由后台按计划从公开数据源更新；匹配时只读取岗位库，不会临时把你的简历发送给搜索服务。
        </p>
        <p>
          {catalog.configured ? `当前有 ${catalog.freshJobCount || 0} 个最新岗位` : "岗位库尚未配置"}
          {catalog.lastRefreshAt ? ` · 最近更新 ${new Date(catalog.lastRefreshAt).toLocaleString("zh-CN", { hour12: false })}` : ""}
        </p>
        {catalog.lastStatus === "failed" || catalog.lastStatus === "partial" ? (
          <p className="error" role="status">上次岗位库更新未全部完成，系统会继续按计划重试。</p>
        ) : null}
      </div>}
      {state.services?.delivery && <div className="detail-group">
        <h2>发信方式</h2>
        {sender.kind === "gmail_api" ? (
          <>
            <p className="oauth-status">Gmail 已连接</p>
            <p className="muted">
              投递会从 <strong>{state.user.email}</strong> 直接发出，并保存在 Gmail 的“已发送”中，因此不会额外密送给自己。
            </p>
            <div className="oauth-connect">
              <a className="oauth-btn" href="/api/oauth/google/start?consent=v1">重新连接 Gmail</a>
            </div>
          </>
        ) : sender.kind === "resend" ? (
          <>
            <p className="oauth-status">平台统一代发，已就绪</p>
            <p className="muted">
              无需任何邮箱设置。企业回复会直接到 <strong>{state.user.email}</strong>；每封成功发送的完整邮件和附件也会密送一份到该邮箱，企业看不到密送地址。
            </p>
          </>
        ) : (
          <>
            <p className="error" role="alert">{sender.error || "发信服务暂不可用，请联系站点管理员"}</p>
            {state.loginProvider === "google" && (
              <div className="oauth-connect">
                <a className="oauth-btn" href="/api/oauth/google/start?consent=v1">重新连接 Gmail</a>
              </div>
            )}
          </>
        )}
      </div>}
    </section>
  );
}
