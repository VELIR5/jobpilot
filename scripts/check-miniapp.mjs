import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve("miniapp");
const errors = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(file));
    else files.push(file);
  }
  return files;
}

for (const file of await walk(root)) {
  const relative = path.relative(process.cwd(), file);
  const source = await readFile(file, "utf8");
  try {
    if (file.endsWith(".json")) JSON.parse(source);
    if (file.endsWith(".js")) new vm.Script(source, { filename: relative });
  } catch (error) {
    errors.push(`${relative}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const pages = JSON.parse(await readFile(path.join(root, "app.json"), "utf8")).pages;
if (!Array.isArray(pages) || pages.length === 0 || new Set(pages).size !== pages.length)
  errors.push("app.json needs a non-empty list of unique pages");
let bindings = 0;
for (const page of pages) {
  if (!/^pages\/[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(page)) {
    errors.push("Invalid page path: " + page);
    continue;
  }
  try {
    const [script, markup] = await Promise.all(["js", "wxml", "wxss", "json"].map(ext =>
      readFile(path.join(root, page + "." + ext), "utf8")));
    for (const [, handler] of markup.matchAll(/\b(?:bind|catch):?\w+\s*=\s*["']([A-Za-z_$][\w$]*)["']/g)) {
      const name = handler.replaceAll("$", "\\$");
      if (!new RegExp("(?:^|[\\s,{])" + name + "\\s*\\(").test(script))
        errors.push(page + ": unknown event handler " + handler);
      bindings++;
    }
    for (const [, target] of script.matchAll(/["'\x60]\/(pages\/[\w/-]+)/g)) {
      if (!pages.includes(target)) errors.push(page + ": missing page " + target);
    }
  } catch (error) {
    errors.push(page + ": " + error.message);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("miniapp: JSON and JavaScript OK, " + pages.length + " pages, " + bindings + " event bindings checked");
}
