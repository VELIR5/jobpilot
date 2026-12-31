"use client";
import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { ARCHIVE_BYTES, parseBackup, type BoardArchive } from "@/domain/board-archive";
import { api, message } from "./resource";

export function BoardTools({ reload }: { reload: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BoardArchive | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function preview(file: File) {
    setBusy(true); setPending(null); setNotice("");
    try {
      if (file.size > ARCHIVE_BYTES) throw new Error("请选择 10 MB 以内的看板备份。");
      const data = parseBackup(await file.text());
      if (!data.items.length) throw new Error("这份备份中没有职位。");
      setPending(data);
    } catch (error) { setNotice(message(error)); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const result = await api<{ added: number; skipped: number }>("/api/opportunities/backup", "POST", pending);
      setNotice("已添加 " + result.added + " 条，跳过 " + result.skipped + " 条已有记录。");
      setPending(null);
      await reload();
    } catch (error) { setNotice(message(error)); }
    finally { setBusy(false); }
  }
  return <details className="jp-mail jp-backups">
    <summary>导入或导出看板</summary>
    <p>可使用离线版的 JSON 备份。导入只增加新记录，跳过已有编号，不会发送简历。备份包含私人笔记，请妥善保管。</p>
    <div className="jp-actions">
      <a className="jp-outline" href="/api/opportunities/backup" download><Download size={16}/>导出看板</a>
      <button type="button" disabled={busy} onClick={() => input.current?.click()}><FileUp size={16}/>选择备份</button>
      <input type="file" hidden accept=".json" ref={input} onChange={e => {
        const file = e.currentTarget.files?.[0];
        if (file) void preview(file);
        e.currentTarget.value = "";
      }}/>
    </div>
    {pending && <div role="group" aria-label="确认导入"><p>文件含 {pending.items.length} 条职位，确认后才会上传到当前账户。</p>
      <div className="jp-actions"><button disabled={busy} onClick={() => setPending(null)}>取消</button>
        <button className="jp-btn" disabled={busy} onClick={submit}>{busy ? "导入中…" : "确认导入"}</button></div></div>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
