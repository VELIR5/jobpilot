"use client";
import { useState } from "react";
import { categories } from "@/domain/controls";
import { api, message } from "./resource";

export function Report({ resultId, reload }: { resultId: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState("");
  return <details className="jp-mail"><summary>举报过期、虚假或异常职位</summary>
    <p>提交后会取消本轮对该职位的勾选，并将职位来源和原因交给运营方复核。请勿向招聘方支付押金或提供验证码。</p>
    <form className="form-grid" onSubmit={async event => {
      event.preventDefault(); if (busy) return;
      const reason = new FormData(event.currentTarget).get("reason");
      setBusy(true); setResponse("");
      try {
        await api("/api/reports", "POST", { resultId, reason });
        setResponse("已收到举报，请暂停向该岗位投递。");
        await reload();
      } catch (e) { setResponse(message(e)); }
      finally { setBusy(false); }
    }}>
      <label>原因<select name="reason" required defaultValue=""><option value="" disabled>请选择</option>{categories.map(v => <option key={v}>{v}</option>)}</select></label>
      <button disabled={busy}>提交举报</button>
    </form>
    {response && <p role="status">{response}</p>}
  </details>;
}
