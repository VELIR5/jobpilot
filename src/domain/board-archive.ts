import { z } from "zod";
import { entry } from "./entry";
import { STAGES } from "./opportunities";

export const ARCHIVE_BYTES = 10 * 1024 * 1024;
export const BOARD_CAPACITY = 3000;
const event = z.object({ stage: z.enum(STAGES), createdAt: z.iso.datetime() });
export const boardRecord = entry.extend({
  id: z.string().uuid(),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), jobId: z.null(),
  events: z.array(event).max(5000),
}).refine(item => !item.events.length || item.events.at(-1)?.stage === item.stage,
  "当前阶段与最后一条记录不符");
export const boardArchive = z.object({
  version: z.literal(1),
  items: z.array(boardRecord).max(BOARD_CAPACITY),
}).refine(data => new Set(data.items.map(item => item.id)).size === data.items.length, "备份中包含重复记录");
export type BoardArchive = z.infer<typeof boardArchive>;

export function parseBackup(text: string) {
  let input;
  try { input = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new Error("文件不是有效的 JSON 备份。"); }
  const parsed = boardArchive.safeParse(input);
  if (!parsed.success) throw new Error("文件格式或记录有误，请选择 JobPilot 看板备份，不要使用完整账户导出。");
  return parsed.data;
}

// Split on record boundaries and measure the exact UTF-8 JSON body sent by api().
export function backupParts(archive: BoardArchive, limit = ARCHIVE_BYTES): BoardArchive[] {
  const encoder = new TextEncoder();
  const overhead = encoder.encode(JSON.stringify({ version: 1, items: [] })).byteLength;
  const parts: BoardArchive[] = [];
  let items: BoardArchive["items"] = [];
  let bytes = overhead;
  for (const item of archive.items) {
    const length = encoder.encode(JSON.stringify(item)).byteLength;
    if (length + overhead > limit) throw new Error("有一条职位记录超过单次导入上限。");
    if (bytes + length + (items.length ? 1 : 0) > limit) {
      parts.push({ version: 1, items });
      items = [];
      bytes = overhead;
    }
    bytes += length + (items.length ? 1 : 0);
    items.push(item);
  }
  if (items.length) parts.push({ version: 1, items });
  return parts;
}
