"use client";
import { listingLink } from "@/domain/links";
import { useState } from "react";
import { api, message, useResource } from "./resource";

type Snapshot = {
  services: { catalog: boolean; delivery: boolean };
  reports: { jobId: string; title: string; company: string; reason: string; count: number; url: string }[];
  hidden: { jobId: string; title: string; company: string }[];
  checks: { label: string; ok: boolean }[];
  release: string; publicSignup: boolean; selling: boolean; pendingOrders: number; detachedPayments: number; activePasses: number;
  sources: { name: string; lastSuccessAt: string | null; lastItemCount: number; failed: number }[];
};

export function Operations() {
  const { data, error, reload } = useResource<Snapshot>("/api/operations");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function decide(jobId: string, action: "hide" | "restore" | "dismiss") {
    if (busy || !window.confirm("确认处理该职位及其所有待处理举报？")) return;
    setBusy(true); setNotice("");
    try {
      await api("/api/reports", "PATCH", { jobId, action });
      await reload();
      setNotice("处理结果已保存。");
    } catch (e) { setNotice(message(e)); }
    finally { setBusy(false); }
  }
  return <section className="detail-group"><div className="jp-line"><h2>运营状态</h2><button onClick={reload}>刷新</button></div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>版本 {data.release} · {data.publicSignup ? "开放注册" : "受邀访问"} · {data.selling ? "销售开启" : "销售关闭"}</p>
      <p>岗位服务{data.services.catalog ? "开启" : "关闭"} · 邮件投递{data.services.delivery ? "开启" : "关闭"}</p>
      <p>有效付费账户 {data.activePasses} · 超过一小时未确认的订单 {data.pendingOrders}</p>
      {data.detachedPayments > 0 && <p role="alert" className="jp-overdue">有 {data.detachedPayments} 笔注销后到账的订单，请在商户平台核实并处理退款。</p>}
      <p className="muted">这些检查反映配置和数据库状态，实际送达、签约、备案及数据授权需单独确认。</p>
      {data.checks.map(check => <div key={check.label} className="jp-line jp-check-row">
        <span>{check.label}</span><span className={check.ok ? "jp-stage offer" : "jp-overdue"}>{check.ok ? "通过" : "待处理"}</span>
      </div>)}
      <h3>职位举报与处理</h3>
      {notice && <p role="status">{notice}</p>}
      {!data.reports.length && <p>暂无待处理举报。</p>}
      {data.reports.map((r,i) => <article className="jp-mail" key={i}>
        <b>{r.company} · {r.title}</b><p>{r.reason} · {r.count} 次</p>
        <p>{listingLink(r.url) ? <a href={listingLink(r.url)!} rel="noreferrer" target="_blank">核对原始来源</a> : "来源链接无效"}</p>
        <div className="jp-actions"><button disabled={busy} onClick={() => void decide(r.jobId,"hide")}>暂停展示及投递</button>
          <button disabled={busy} onClick={() => void decide(r.jobId,"dismiss")}>已核对，保留展示</button></div>
      </article>)}
      {data.hidden.map(r => <p key={r.jobId} className="jp-line">已暂停 · {r.company} {r.title}
        <button disabled={busy} onClick={() => void decide(r.jobId,"restore")}>解除暂停</button></p>)}
      {data.sources.length > 0 && <h3>岗位源</h3>}
      {data.sources.map((s,i) => <p key={i}>{s.name} · {s.failed ? "更新异常" : s.lastSuccessAt ? "最近获取 " + s.lastItemCount + " 条" : "等待首次更新"}
        {s.lastSuccessAt && <small> · {new Date(s.lastSuccessAt).toLocaleString("zh-CN")}</small>}</p>)}
    </>}
  </section>;
}
