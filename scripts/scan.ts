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
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(root);

let total = 0, open = 0, done = 0, withOwner = 0, unassigned = 0, overdue = 0;
const owners = new Map<string, number>();
const tags = new Map<string, number>();

for (const f of files) {
  let content = "";
  try { content = readFileSync(f, "utf8"); } catch { continue; }
  const res = parseFile(f.replace(root, "").replace(/\\/g, "/"), content);
  for (const t of res.tasks) {
    if (t.cancelled) continue;
    total++;
    if (t.completed) done++; else open++;
    if (t.owner) { withOwner++; owners.set(t.owner, (owners.get(t.owner) || 0) + 1); }
    else unassigned++;
    if (!t.completed && t.overdueDays > 0) overdue++;
    for (const tag of t.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
  }
}

console.log("Markdown 文件: " + files.length);
console.log("任务总数: " + total + "（未完成 " + open + "，已完成 " + done + "，逾期 " + overdue + "）");
console.log("有负责人: " + withOwner + "，未标记负责人: " + unassigned);
console.log("负责人分布: " + JSON.stringify([...owners.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10)));
console.log("高频标签: " + JSON.stringify([...tags.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10)));
