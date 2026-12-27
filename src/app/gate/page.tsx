"use client";
import { submitSignIn } from "@/components/sign-in";
import { useState } from "react";
import { Brand } from "@/components/Brand";

export default function GatePage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="invite-page">
      <div className="invite-panel">
        <Brand />
        <div className="eyebrow">JobPilot 访问</div>
        <h1>输入访问密码</h1>
        <p className="muted">
          当前站点仅受邀开放。输入运营方提供的访问密码后，再验证你的邮箱。
        </p>
        <form
          className="form-grid"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              setError(await submitSignIn("/api/gate", event.currentTarget));
            } catch {
              setError("服务暂时不可用，请检查网络后重试。");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>访问密码<input autoFocus required name="password" type="password" autoComplete="current-password" /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "正在验证…" : "进入"}</button>
        </form>
      </div>
    </main>
  );
}
