"use client";
import { useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { backupParts, parseBackup, type BoardArchive } from "@/domain/board-archive";
import { api, message } from "./resource";

export function BoardTools({ reload }: { reload: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BoardArchive[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function preview(file: File) {
    setBusy(true); setPending(null); setNotice("");
    try {
      if (file.size > 256 * 1024 * 1024) throw new Error("请选择 256 MiB 以内的看板备份。");
      const data = parseBackup(await file.text());
      if (!data.items.length) throw new Error("这份备份中没有职位。");
      setPending(backupParts(data));
    } catch (error) { setNotice(message(error)); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (!pending || busy) return;
    setBusy(true);
    let completed = 0, added = 0, skipped = 0;
    try {
      for (const part of pending) {
        setNotice("正在导入第 " + (completed + 1) + " / " + pending.length + " 批…");
        const result = await api<{ added: number; skipped: number }>("/api/opportunities/backup", "POST", part);
        completed++;
        added += result.added;
        skipped += result.skipped;
      }
      setNotice("已添加 " + added + " 条，跳过 " + skipped + " 条已有记录。");
      setPending(null);
    } catch (error) {
      setPending(pending.slice(completed));
      setNotice(message(error) + (completed ? " 已保存 " + added + " 条新记录，可继续导入剩余批次。" : ""));
    } finally {
      await reload();
      setBusy(false);
    }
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
    {pending && <div role="group" aria-label="确认导入"><p>将导入 {pending.reduce((n, p) => n + p.items.length, 0)} 条职位，确认后才会上传到当前账户。
      {pending.length > 1 && "分 " + pending.length + " 批保存，已完成的批次会保留。"}</p>
      <div className="jp-actions"><button disabled={busy} onClick={() => setPending(null)}>取消</button>
        <button className="jp-btn" disabled={busy} onClick={submit}>{busy ? "导入中…" : "确认导入"}</button></div></div>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
