"use client";
import { useEffect, useState } from "react";
import { Download, ShieldCheck, RefreshCw } from "lucide-react";
import { api, message, useResource } from "./resource";

type Bill = {
  paid: boolean; included: boolean; validUntil: number | null; price: number | null;
  operator: { email: string; name: string };
  orders: { id: string; createdAt: number; amountFen: number; status: string; validUntil: number | null }[];
};
type Profile = { sessions: number; google: boolean; wechat: boolean; canBind: boolean };
const money = (fen: number) => "¥" + (fen / 100).toFixed(2);
const time = (ms: number) => new Date(ms).toLocaleString("zh-CN", { hour12: false });

export function Billing() {
  const { data, reload, error } = useResource<Bill>("/api/billing");
  const [busy, setBusy] = useState(false);
  const [agreedPrice, setAgreedPrice] = useState<number | null>(null);
  const agree = !!data?.price && agreedPrice === data.price;
  const [notice, setNotice] = useState("");
  const returned = typeof window !== "undefined" && new URLSearchParams(location.search).get("payment") === "return";
  useEffect(() => {
    if (!returned || !data || data.paid || data.orders[0]?.status !== "pending") return;
    let runs = 0;
    const timer = setInterval(() => { void reload(); if (++runs >= 6) clearInterval(timer); }, 5000);
    return () => clearInterval(timer);
  }, [returned, data?.paid, data?.orders[0]?.status, reload]);
  async function queryOrder(orderId: string) {
    setBusy(true); setNotice("");
    try {
      await api("/api/billing", "POST", { orderId });
      await reload();
      setNotice("已核对订单，请查看下方最新状态。");
    } catch (e) { setNotice(message(e)); }
    finally { setBusy(false); }
  }
  async function buy() {
    if (!data?.price || !agree || busy) return;
    setBusy(true);
    try {
      const result = await api<{ url: string }>("/api/billing", "POST", {
        agreement: "v1", price: data.price, mobile: /Android|iPhone|iPad/i.test(navigator.userAgent),
      });
      location.assign(result.url);
    } catch (e) { setNotice(message(e)); setBusy(false); void reload(); }
  }
  return <section className="detail-group jp-billing">
    <div className="jp-line"><h2>方案与订单</h2><a href="/plans">查看权益</a></div>
    {error && <button onClick={reload}>{error} · 重试</button>}
    {data && <>
      <p>{data.paid ? "Pro 有效至 " + time(data.validUntil!) : data.included ? "当前站点已包含 Pro 岗位准备工具，无需付费。" : "当前为基础版"}</p>
      {returned && !data.paid && <p role="status">尚未收到开通确认。若已付款，请先刷新订单，不要重复支付。</p>}
      {data.price && !data.paid ? <div className="jp-box">
        <strong>JobPilot Pro · {money(data.price)} / 30 天</strong>
        <p>逐项对照简历、准备面试问题、打印清单。一次性购买，不自动续费。由 {data.operator.name} 提供。</p>
        <label className="jp-consent"><input type="checkbox" checked={agree} onChange={e => setAgreedPrice(e.target.checked ? data.price : null)}/>
          <span>确认金额和期限，已阅读<a href="/terms" target="_blank">服务与退款条款</a></span></label>
        <button className="jp-btn" disabled={!agree || busy} onClick={buy}>{busy ? "正在打开支付宝…" : "前往支付宝支付 " + money(data.price)}</button>
      </div> : null}
      {notice && <p role="status">{notice}</p>}
      {data.orders.length > 0 && <><button className="jp-text-btn" onClick={reload}><RefreshCw size={14}/>刷新订单</button>
        {data.orders.map(order => <article key={order.id}><b>{money(order.amountFen)} · {order.status === "paid" ? "已支付" : order.status === "closed" ? "交易关闭或已退款" : order.createdAt + 1800000 < Date.now() ? "付款窗口已结束" : "等待支付确认"}</b>
          <small>{time(order.createdAt)} · 订单号 {order.id}</small>
          {order.status !== "closed" && <button disabled={busy} className="jp-text-btn" onClick={() => void queryOrder(order.id)}>向支付宝核对状态</button>}</article>)}
        {data.operator.email && <a href={"mailto:" + data.operator.email}>咨询订单或退款</a>}</>}
    </>}
  </section>;
}

export function AccountTools({ email }: { email: string }) {
  const { data, reload, error } = useResource<Profile>("/api/account");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState("");
  async function change(action: string) {
    if (busy) return;
    setBusy(true); setNotice("");
    try {
      await api("/api/account", action === "delete" ? "DELETE" : "POST", { action, confirm, email });
      if (action === "delete" || action === "logoutAll") location.replace("/welcome");
      else if (action === "disconnectGoogle" || action === "unbind") location.reload();
    } catch (e) { setNotice(message(e)); }
    finally { setBusy(false); }
  }
  return <section className="detail-group">
    <h2>隐私与安全</h2>
    {error && <button onClick={reload}>{error} · 重试</button>}
    {data && <><p><ShieldCheck size={16}/> 当前有 {data.sessions} 个有效会话。退出所有设备后需重新验证。</p>
      <div className="jp-actions">
        <a className="jp-outline" href="/api/account?export=json" download><Download size={16}/>导出个人数据</a>
        <button disabled={busy} onClick={() => void change("logoutAll")}>退出所有设备</button>
        {data.wechat && <button disabled={busy} onClick={() => void change("unbind")}>解除微信绑定</button>}
        {data.google && <button disabled={busy} onClick={() => void change("disconnectGoogle")}>移除本地 Gmail 授权</button>}
      </div></>}
    <p className="muted">导出文件含简历解析结果、职位、笔记、投递和订单记录，不含原始附件或登录凭证。请妥善保管。</p>
    <p><a href="/privacy">隐私说明</a> · <a href="/terms">服务条款</a></p>
    {!deleting ? <button className="jp-danger" onClick={() => setDeleting(true)}>注销账户</button> :
      <div className="form-grid jp-box"><strong>注销后无法恢复</strong>
        <p>将删除求职记录、简历、绑定及所有会话，未使用的权益也会失效。已发送邮件无法撤回，订单与账户解除关联。请先导出数据并处理退款。</p>
        <label>输入“注销账户”确认删除 {email}<input autoComplete="off" value={confirm} onChange={e => setConfirm(e.target.value)}/></label>
        <div className="jp-actions"><button disabled={busy} onClick={() => { setDeleting(false); setConfirm(""); }}>取消</button>
          <button disabled={busy || confirm !== "注销账户"} className="jp-danger" onClick={() => void change("delete")}>永久注销</button></div>
      </div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
