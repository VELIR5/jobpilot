"use client";
import { useResource } from "./resource";

type Snapshot = {
  checks: { label: string; ok: boolean }[];
  release: string; publicSignup: boolean; selling: boolean; pendingOrders: number; activePasses: number;
  sources: { name: string; lastSuccessAt: string | null; lastItemCount: number; failed: number }[];
};

export function Operations() {
  const { data, error, reload } = useResource<Snapshot>("/api/operations");
  return <section className="detail-group"><div className="jp-line"><h2>运营状态</h2><button onClick={reload}>刷新</button></div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>版本 {data.release} · {data.publicSignup ? "开放注册" : "受邀访问"} · {data.selling ? "销售开启" : "销售关闭"}</p>
      <p>有效付费账户 {data.activePasses} · 超过一小时未确认的订单 {data.pendingOrders}</p>
      <p className="muted">这些检查反映配置和数据库状态，实际送达、签约、备案及数据授权需单独确认。</p>
      {data.checks.map(check => <div key={check.label} className="jp-line jp-check-row">
        <span>{check.label}</span><span className={check.ok ? "jp-stage offer" : "jp-overdue"}>{check.ok ? "通过" : "待处理"}</span>
      </div>)}
      {data.sources.length > 0 && <h3>岗位源</h3>}
      {data.sources.map((s,i) => <p key={i}>{s.name} · {s.failed ? "更新异常" : s.lastSuccessAt ? "最近获取 " + s.lastItemCount + " 条" : "等待首次更新"}
        {s.lastSuccessAt && <small> · {new Date(s.lastSuccessAt).toLocaleString("zh-CN")}</small>}</p>)}
    </>}
  </section>;
}
