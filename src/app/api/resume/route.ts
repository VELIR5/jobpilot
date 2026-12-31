import { extractResumeText, RESUME_TYPES, structureResume } from "@/application/resume-parser";
import { id, now, one, run, transaction } from "@/infrastructure/db";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { authenticated, readLimited } from "@/infrastructure/api";
import { take, throttled } from "@/infrastructure/limits";
import { uploadRoot } from "@/infrastructure/privacy";

export const POST = authenticated(async (req, user) => {
  if (!take("upload:" + user.id, 10, 600_000)) return throttled(600);
  const payload = await readLimited(req, 5 * 1024 * 1024 + 65536);
  if (!payload)
    return Response.json({ error: "文件过大，请上传 5MB 以内的简历" }, { status: 413 });
  const form = await new Response(new Uint8Array(payload), { headers: req.headers }).formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "请选择简历文件" }, { status: 400 });
  const original = form?.get("originalName");
  const filename = req.headers.has("authorization") && typeof original === "string" && original ? original : file.name;
  const extension = path.extname(filename).toLowerCase();
  const mime = !file.type || file.type === "application/octet-stream" || (req.headers.has("authorization") && typeof original === "string")
    ? ({ ".pdf": RESUME_TYPES[0], ".docx": RESUME_TYPES[1], ".txt": RESUME_TYPES[2] } as Record<string, string>)[extension]
    : file.type;
  if (!RESUME_TYPES.includes(mime as typeof RESUME_TYPES[number]) || file.size > 5 * 1024 * 1024) {
    return Response.json({ error: "仅支持 5MB 内的 PDF、DOCX 或 TXT" }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const matches = (mime === RESUME_TYPES[0] && extension === ".pdf" && bytes.subarray(0, 5).toString() === "%PDF-") ||
    (mime === RESUME_TYPES[1] && extension === ".docx" && bytes.length > 4 && bytes.readUInt32LE(0) === 0x04034b50) ||
    (mime === RESUME_TYPES[2] && extension === ".txt" && !bytes.includes(0));
  if (!matches || /[\\/\r\n]/.test(filename) || filename.length > 255)
    return Response.json({ error: "请检查简历文件名、扩展名和实际文件类型" }, { status: 400 });
  let text = "";
  try {
    text = await extractResumeText(bytes, mime);
  } catch {
    return Response.json({ error: "无法读取简历，请检查文件是否加密、损坏或包含过大的嵌入内容" }, { status: 422 });
  }
  if (text.trim().length < 20) return Response.json({ error: "没有提取到足够文字；扫描版 PDF 请先进行 OCR" }, { status: 422 });

  const directory = uploadRoot();
  await mkdir(directory, { recursive: true });
  const resumeId = id();
  const filePath = path.join(/* turbopackIgnore: true */ directory, resumeId);
  await writeFile(filePath, bytes, { flag: "wx", mode: 0o600 });
  try {
    const parsed = structureResume(text);
    const missing = Object.entries(parsed).filter(([, value]) => !value || (Array.isArray(value) && !value.length)).map(([key]) => key);
    const version = { id: id(), resumeId, parsedJson: JSON.stringify(parsed), missingJson: JSON.stringify(missing), source: "local_parser", createdAt: now() };
    transaction(() => {
      if (!one("SELECT 1 FROM users WHERE id=?", user.id)) throw new Error("Account no longer active");
      run("INSERT INTO resumes(id,fileName,fileType,filePath,confirmed,currentVersionId,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?,?,?,?)", resumeId, filename, mime, filePath, 0, null, now(), now(),user.id);
      run("INSERT INTO resume_versions VALUES(?,?,?,?,?,?)", version.id, version.resumeId, version.parsedJson, version.missingJson, version.source, version.createdAt);
    });
    return Response.json({ id: resumeId, versions: [version], extractedCharacters: text.length });
  } catch (error) {
    await unlink(filePath).catch(() => undefined);
    return Response.json({ error: "解析结果保存失败，请重试" }, { status: 500 });
  }
}, { customBody: true });
