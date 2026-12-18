import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../src/taskParser";
import { renderStatusList } from "../src/render";

const vault = "E:/00_个人档案与日常/Obsidian库/网络优化/那年那事";
const cfg = JSON.parse(readFileSync(join(vault, ".obsidian/plugins/task-push-dingtalk/data.json"), "utf8"));
const rosterNames = (cfg.owners || []).map((o: any) => o.name);

const files: string[] = [];
function walk(dir: string, depth = 0) {
  if (depth > 8) return;
  let es: string[] = [];
  try { es = readdirSync(dir); } catch { return; }
  for (const e of es) {
    if ([".obsidian", ".trash", ".git", "node_modules", "99模板"].includes(e)) continue;
    const p = join(dir, e);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(vault);

const all: any[] = [];
for (const f of files) {
  const rel = f.replace(vault, "").replace(/\\/g, "/").replace(/^\//, "");
  const parsed = parseFile(rel, readFileSync(f, "utf8"), new Date(2026, 11, 18), { rosterNames, suffixOwner: true });
  for (const t of parsed.tasks) {
    if (t.completed || t.cancelled) continue;
    if (!t.owner) continue;
    if (t.text.trim() === "") continue;
    all.push(t);
  }
}

const ctx = { now: new Date(2026, 11, 18), vaultName: "v" };
const out = renderStatusList(all, ctx, "无线工作进度", { mentionStyle: "name", owners: cfg.owners || [] });
console.log(out.text);
console.log("\n[命中手机号] " + out.mentioned.join(","));
console.log("[未分配任务，不进入清单] " + (() => {
  let n = 0;
  for (const f of files) {
    const rel = f.replace(vault, "").replace(/\\/g, "/").replace(/^\//, "");
    const parsed = parseFile(rel, readFileSync(f, "utf8"), new Date(2026, 11, 18), { rosterNames, suffixOwner: true });
    n += parsed.tasks.filter((t) => !t.completed && !t.cancelled && !t.owner && t.text.trim()).length;
  }
  return n;
})());
