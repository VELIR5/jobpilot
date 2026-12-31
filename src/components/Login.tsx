"use client";
import { useEffect, useState } from "react";
import { ArrowRight, MailCheck } from "lucide-react";
import { Brand } from "./Brand";
import { finishLogin } from "./sign-in";

export function Login({ emailReady, googleReady, support, delivery }: { delivery: boolean; emailReady: boolean; googleReady: boolean; support: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (new URLSearchParams(location.search).has("authError")) setError("Google 授权未完成，请重试或使用邮箱验证码。");
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(v => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(verify: boolean) {
    if (busy || !consent || (!verify && wait > 0)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: verify ? code : undefined, consent }) });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error || "暂时无法登录，请稍后重试");
        const seconds = Number(response.headers.get("retry-after"));
        if (Number.isInteger(seconds) && seconds > 0) setWait(Math.min(seconds, 3600));
        else if (response.status === 429) setWait(60);
      } else if (verify) finishLogin();
      else { setSent(true); setCode(""); setWait(60); }
    } catch { setError("网络连接失败，请检查网络后重试。"); }
    finally { setBusy(false); }
  }

  return <main className="invite-page"><div className="invite-panel jp-login"><Brand />
    <h1>{sent ? "查看你的邮箱" : "登录求职工作台"}</h1>
    <p className="muted">{sent ? "验证码已发往 " + email + "，10 分钟内有效。" :
      emailReady ? "首次验证后将自动创建个人账户。" : googleReady ? "请用 Google 账户继续。" : "登录服务暂未开放。你仍可以免费体验岗位分析。"}</p>
    <form className="form-grid" onSubmit={e => { e.preventDefault(); if (emailReady) void submit(sent); }}>
      {emailReady && (sent ? <label>六位验证码<input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} /></label> :
      <label>邮箱地址<input type="email" required maxLength={254} autoComplete="email" placeholder="name@company.com" value={email} onChange={e => setEmail(e.target.value)} /></label>)}
      {(emailReady || googleReady) && <label className="jp-consent"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)}/>
        <span>我已阅读并同意<a href="/terms" target="_blank">服务条款</a>与<a href="/privacy" target="_blank">隐私说明</a></span></label>}
      {error && <p className="error" role="alert">{error}</p>}
      {emailReady && <button className="jp-btn" disabled={busy || !consent || (!sent && wait > 0)}>
        {busy ? "正在处理…" : sent ? "验证并登录" : wait ? wait + " 秒后重试" : "获取验证码"} <ArrowRight size={17}/></button>}
      {sent && <div className="jp-line">
        <button type="button" className="jp-text-btn" disabled={busy} onClick={() => { setSent(false); setWait(0); setError(""); }}>更换邮箱</button>
        <button type="button" className="jp-text-btn" disabled={busy || !!wait || !consent} onClick={() => void submit(false)}>{wait ? wait + " 秒后重发" : "重发验证码"}</button>
      </div>}
      {googleReady && !sent && <button className="jp-outline" type="button" disabled={!consent || busy} onClick={() => location.assign("/api/oauth/google/start?consent=v1")}><MailCheck size={18}/> {delivery ? "Google 登录并授权 Gmail 发信" : "使用 Google 登录"}</button>}
    </form>
    {!emailReady && support && <p><a href={"mailto:" + support}>联系支持</a></p>}
    <a className="jp-back-link" href="/welcome#try">先体验岗位分析</a>
  </div></main>;
}
