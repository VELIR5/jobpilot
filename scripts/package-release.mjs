import { Parser } from "htmlparser2";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
const source = [
  ".dockerignore", ".env.example", ".gitignore", "Dockerfile", "compose.yaml", "package.json", "package-lock.json",
  "next.config.mjs", "next-env.d.ts", "tsconfig.json", "vitest.config.mts", "LICENSE", "CHANGELOG.md", "README.md",
  "README.zh-CN.md", "SECURITY.md", "config/job-feeds.example.json", "prisma", "src", "offline", "scripts", "miniapp",
  "docs/LAUNCH.md", "docs/MARKET.md", "docs/PRODUCTION_DEPLOYMENT.md", "docs/JOB_CATALOG.md",
  "docs/GOOGLE_OAUTH_SETUP.md", "data/screenshots/workspace-web.png",
];
const head = git("rev-parse", "HEAD");
const { version } = JSON.parse(git("show", "HEAD:package.json"));
assert.match(version, /^\d+\.\d+\.\d+$/);
const lock = JSON.parse(git("show", "HEAD:package-lock.json"));
assert.equal(lock.version, version);
assert.equal(lock.packages[""].version, version);
assert.equal(git("status", "--porcelain", "--", ...source), "", "Commit the release inputs first");
for (const name of ["react", "react-dom", "scheduler", "esbuild", "lucide-react", "zod"]) {
  const actual = JSON.parse(await readFile("node_modules/" + name + "/package.json", "utf8"));
  assert.equal(actual.version, lock.packages["node_modules/" + name].version, "Run npm ci to restore " + name);
}
const base = "JobPilot-" + version;
const root = path.join("output", "release", "v" + version);
await mkdir(root, { recursive: true });
const sums = [];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
async function store(name, bytes) {
  const file = path.join(root, name);
  await writeFile(file, bytes);
  assert.equal(digest(await readFile(file)), digest(bytes));
  sums.push(digest(bytes) + "  " + name);
}
async function archive(label, target, prefix, required, paths = []) {
  const zip = execFileSync("git", ["-c", "core.autocrlf=false", "archive", "--format=zip",
    "--mtime=" + git("show", "-s", "--format=%cI", head), "--prefix=" + prefix + "/", target, ...paths],
    { env: { ...process.env, TZ: "UTC" }, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const parsed = await JSZip.loadAsync(zip, { checkCRC32: true });
  const files = Object.values(parsed.files).filter(entry => !entry.dir);
  for (const entry of files) {
    const name = entry.name.slice(prefix.length + 1);
    assert.ok(entry.name.startsWith(prefix + "/") && entry.name === entry.unsafeOriginalName);
    assert.doesNotMatch(name, /(^|\/)(?:\.env(?!\.example$)|\.git\/|\.local-logs\/|node_modules\/|uploads\/|job-feeds\.json$|project\.private\.|.*\.(?:key|pem|db|sqlite|log|pfx|p12|pyc)$)/i);
    assert.notEqual(Number(entry.unixPermissions) & 0o170000, 0o120000, "No symlinks in downloads");
  }
  for (const name of required) assert.ok(parsed.file(prefix + "/" + name), "Missing " + name);
  const mini = label === "WeChat" ? "" : "miniapp/";
  const config = JSON.parse(await parsed.file(prefix + "/" + mini + "project.config.json").async("string"));
  assert.equal(config.appid, "touristappid");
  console.log(label + " checked " + files.length + " files including ZIP CRCs");
  await store(base + "-" + label + ".zip", zip);
}

await import("./build-offline.mjs");
const offline = await readFile(path.join("output", "release", base + "-Offline.html"));
const html = offline.toString("utf8");
let policy = "", script = "", scripts = 0, inScript = false;
const parser = new Parser({
  onopentag(tag, attrs) {
    if (tag === "meta" && attrs["http-equiv"]?.toLowerCase() === "content-security-policy") policy = attrs.content;
    if (tag === "script") {
      assert.ok(!Object.hasOwn(attrs, "src"), "External scripts cannot be included in an offline release");
      scripts++;
      inScript = true;
    }
    if (tag === "link") assert.ok(!Object.hasOwn(attrs, "href"));
  },
  ontext(text) { if (inScript) script += text; },
  onclosetag(tag) { if (tag === "script") inScript = false; },
});
parser.end(html);
assert.equal(scripts, 1);
assert.ok(script && policy.includes("connect-src 'none'") && html.includes("<title>JobPilot " + version));
assert.ok(policy.includes("script-src 'sha256-" + createHash("sha256").update(script).digest("base64") + "'"));
await store(base + "-Offline.html", offline);
await archive("Server", head, base, [...source.filter(s => /\.[^.]+$/.test(s) || ["Dockerfile", "LICENSE"].includes(s)),
  "src/app/api/health/route.ts", "scripts/preflight.mjs", "prisma/seed.ts", "offline/main.tsx"], source);
await archive("WeChat", head + ":miniapp", base + "-WeChat", ["app.json", "app.js", "config.js", "pages/tracker/index.js"]);
await writeFile(path.join(root, "SHA256SUMS.txt"), sums.join("\n") + "\n");
console.log("Verified release files for " + head + " in " + root);
