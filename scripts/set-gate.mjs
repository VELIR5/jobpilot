import { gateOptions } from "../src/infrastructure/gate-format.mjs";
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Run this command in an interactive terminal. Password arguments are not accepted.");
  process.exit(1);
}
function prompt(label) {
  return new Promise((done, reject) => {
    let value = "";
    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdin.resume();
    function finish() {
      process.stdin.removeListener("data", input);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
    }
    function input(chunk) {
      for (const c of chunk) {
        if (c === "\u0003") { finish(); reject(new Error("Cancelled")); return; }
        if (c === "\r" || c === "\n") { finish(); done(value); return; }
        if (c === "\b" || c === "\u007f") value = Array.from(value).slice(0, -1).join("");
        else if (c >= " " && value.length <= 512) value += c;
      }
    }
    process.stdin.on("data", input);
  });
}

const target = resolve(".env");
if (!existsSync(target)) throw new Error("Create .env from .env.example first.");
const original = readFileSync(target, "utf8");
const value = await prompt("New access password (12–512 characters, hidden): ");
if (value.length < 12 || value.length > 512 || !value.trim() || value !== await prompt("Repeat password: "))
  throw new Error("Password length or confirmation mismatch. Configuration unchanged.");
const salt = randomBytes(16).toString("hex");
const digest = scryptSync(value, salt, 32, gateOptions).toString("hex");
const line = 'JOBPILOT_ACCESS_PASSWORD_HASH="scrypt-v1:' + salt + ':' + digest + '"';
const pattern = /^[ \t]*(?:export[ \t]+)?JOBPILOT_ACCESS_PASSWORD_HASH[ \t]*=.*$/gm;
if ((original.match(pattern) || []).length > 1) throw new Error("Remove duplicate gate entries before updating.");
const content = pattern.test(original) ? original.replace(pattern, line) : original.trimEnd() + "\n" + line + "\n";
const tmp = target + "." + randomBytes(12).toString("hex") + ".tmp";
try {
  writeFileSync(tmp, content, { mode: 0o600, flag: "wx" });
  if (readFileSync(target, "utf8") !== original) throw new Error("Configuration changed during setup.");
  renameSync(tmp, target);
} finally { rmSync(tmp, { force: true }); }
console.log("Access gate updated. Restart the application to apply the new password.");
