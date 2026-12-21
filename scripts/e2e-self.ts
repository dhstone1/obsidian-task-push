import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../src/taskParser";
import { renderOwnerDigest } from "../src/render";
import { dwsSendMarkdown } from "../src/dws";

const vault = "E:/00_个人档案与日常/Obsidian库/网络优化/那年那事";
const cfg = JSON.parse(readFileSync(join(vault, ".obsidian/plugins/task-push-dingtalk/data.json"), "utf8"));
const roster = cfg.owners.map((o: any) => o.name);
const liu = cfg.owners.find((o: any) => o.name === "刘斌");

const files: string[] = [];
function walk(d: string, depth = 0) {
  if (depth > 8) return;
  for (const e of readdirSync(d)) {
    if ([".obsidian", ".trash", ".git", "99模板"].includes(e)) continue;
    const p = join(d, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(vault);

const byOwner = new Map<string, any[]>();
for (const f of files) {
  const rel = f.replace(vault, "").replace(/\\/g, "/").replace(/^\//, "");
  const parsed = parseFile(rel, readFileSync(f, "utf8"), new Date(), { rosterNames: roster, suffixOwner: true });
  for (const t of parsed.tasks) {
    if (t.completed || t.cancelled || t.text.trim() === "" || !t.owner) continue;
    if (!byOwner.has(t.owner)) byOwner.set(t.owner, []);
    byOwner.get(t.owner)!.push(t);
  }
}

let target = "";
for (const [name, list] of byOwner) { if (list.length >= 5) { target = name; break; } }
if (!target) { const first = [...byOwner.keys()][0]; target = first || ""; }
const list = byOwner.get(target) || [];
console.log("用「" + target + "」的 " + list.length + " 条任务做样式验证，发送给刘斌（本人）");

const ctx = { now: new Date(), vaultName: "v" };
const text = renderOwnerDigest(target, list, ctx, 20);
const res = await dwsSendMarkdown(liu.userId, text, false);
console.log("发送:", JSON.stringify(res));
