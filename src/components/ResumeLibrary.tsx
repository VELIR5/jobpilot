"use client";
import { useState } from "react";
import { Download, CheckCircle2 } from "lucide-react";
import { api, message, useResource } from "./resource";

type ResumeFile = { id: string; fileName: string; confirmed: number; updatedAt: string; createdAt: string; referencesCount: number };

export function ResumeLibrary({ reloadState }: { reloadState: () => Promise<void> }) {
  const { data, error, reload } = useResource<{ files: ResumeFile[] }>("/api/resumes");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const files = data?.files || [];
  async function change(file: ResumeFile, remove: boolean) {
    if (busy || !files.length) return;
    const confirmText = remove
      ? "永久删除《" + file.fileName + "》的原件、解析版本和关联匹配记录？此操作无法撤销。"
      : "将《" + file.fileName + "》设为当前简历？已创建的投递任务仍使用原附件。";
    if (!window.confirm(confirmText)) return;
    setBusy(true); setNotice("");
    try {
      await api("/api/resumes", remove ? "DELETE" : "PATCH", { id: file.id, updatedAt: file.updatedAt, currentId: files[0].id });
      await Promise.all([reload(), reloadState()]);
      setNotice(remove ? "已删除所选简历。" : "已切换简历，请核对当前求职偏好。");
    } catch (e) { setNotice(message(e)); await reload(); }
    finally { setBusy(false); }
  }
  return <details className="jp-mail">
    <summary>管理已上传的简历{data && " · " + files.length}</summary>
    {error && <button onClick={reload}>{error} · 重试</button>}
    {data && !files.length && <p>还没有上传简历。</p>}
    {files.map((file, i) => <article key={file.id} className="jp-resume-row">
      <div className="jp-line"><strong>{file.fileName}</strong>
        {i === 0 && <span className="jp-stage"><CheckCircle2 size={13}/> 当前</span>}</div>
      <p>{file.confirmed ? "已确认" : "待确认"} · 上传于 {new Date(file.createdAt).toLocaleString("zh-CN")}
        {file.referencesCount > 0 && " · " + file.referencesCount + " 项投递使用中"}</p>
      <div className="jp-actions">
        <a className="jp-outline" download href={"/api/resumes?download=" + encodeURIComponent(file.id)}><Download size={16}/>原始文件</a>
        {i > 0 && !!file.confirmed && <button disabled={busy} onClick={() => void change(file, false)}>设为当前</button>}
        {!file.referencesCount && <button className="jp-danger" disabled={busy} onClick={() => void change(file, true)}>删除简历</button>}
      </div>
    </article>)}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
