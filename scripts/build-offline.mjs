import { build } from "esbuild";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const result = await build({
  entryPoints: ["offline/main.tsx"], bundle: true, platform: "browser", target: "es2022",
  format: "iife", minify: true, write: false, jsx: "automatic", legalComments: "inline",
  define: { __JOBPILOT_VERSION__: JSON.stringify(version), "process.env.NODE_ENV": '"production"' },
});
const js = result.outputFiles[0].text.replace(/\r\n?/g, "\n").replace(/<\/script/gi, "<\\/script");
const integrity = createHash("sha256").update(js).digest("base64");
const css = (await Promise.all(["globals", "workspace"].map(n => readFile("src/app/" + n + ".css", "utf8")))).join("\n");
const notices = [await readFile("LICENSE", "utf8")];
for (const name of ["react", "react-dom", "scheduler", "lucide-react", "zod"]) {
  const dir = "node_modules/" + name;
  const license = (await readdir(dir)).find(n => /^licen[sc]e(\.|$)/i.test(n));
  if (!license) throw new Error("License not found for " + name);
  notices.push(name + "\n" + await readFile(dir + "/" + license, "utf8"));
}
const page = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${integrity}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'">
<title>JobPilot ${version} · 离线求职看板</title><style>${css}</style></head><body>
<div id="root"><p>正在打开离线看板，请使用支持 JavaScript 的现代浏览器。</p></div>
<script>${js}</script><!--\n${notices.join("\n\n").replaceAll("--", "—")}\n--></body></html>`;
await mkdir("output/release", { recursive: true });
const path = "output/release/JobPilot-" + version + "-Offline.html";
await writeFile(path, page.replace(/\r\n?/g, "\n"));
console.log(path);
