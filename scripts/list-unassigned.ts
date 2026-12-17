import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../src/taskParser";

const root = process.argv[2];
const files: string[] = [];
function walk(dir: string, depth = 0) {
  if (depth > 8) return;
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    if (e === ".obsidian" || e === ".trash" || e === ".git" || e === "node_modules") continue;
    const p = join(dir, e);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(root);

let n = 0;
for (const f of files) {
  let content = "";
  try { content = readFileSync(f, "utf8"); } catch { continue; }
  const res = parseFile(f.replace(root, "").replace(/\\/g, "/"), content);
  for (const t of res.tasks) {
    if (t.completed || t.cancelled) continue;
    if (t.owner) continue;
    n++;
    console.log(String(n).padStart(2) + " [" + t.file + ":" + t.line + "] " + JSON.stringify(t.text));
  }
}
console.log("未分配未完成共 " + n + " 条");
