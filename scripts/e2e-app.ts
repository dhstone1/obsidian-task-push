import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../src/taskParser";
import { renderStatusList, renderOwnerDigest } from "../src/render";
import { sendAppMarkdown } from "../src/dingtalk";
import type { Channel, Owner } from "../src/types";

const vault = "E:/00_个人档案与日常/Obsidian库/网络优化/那年那事";
const cfg = JSON.parse(readFileSync(join(vault, ".obsidian/plugins/task-push-dingtalk/data.json"), "utf8"));
const ch: Channel = cfg.channels.find((c: any) => c.type === "app");
const owners: Owner[] = cfg.owners;
const rosterNames = owners.map((o) => o.name);

const files: string[] = [];
function walk(dir: string, depth = 0) {
  if (depth > 8) return;
  for (const e of readdirSync(dir)) {
    if ([".obsidian", ".trash", ".git", "99模板"].includes(e)) continue;
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(vault);

const tasks: any[] = [];
for (const f of files) {
  const rel = f.replace(vault, "").replace(/\\/g, "/").replace(/^\//, "");
  const parsed = parseFile(rel, readFileSync(f, "utf8"), new Date(), { rosterNames, suffixOwner: true });
  for (const t of parsed.tasks) {
    if (t.completed || t.cancelled || !t.owner || !t.text.trim()) continue;
    tasks.push(t);
  }
}

const ctx = { now: new Date(), vaultName: "v" };
const liu = tasks.filter((t) => t.owner === "刘斌");
const liuOwner = owners.find((o) => o.name === "刘斌")!;
console.log("给刘斌发插件格式的待办提醒（" + liu.length + " 项）…");
const text = renderOwnerDigest("刘斌", liu, ctx, 20);
console.log(text);
const res = await sendAppMarkdown(ch, [liuOwner.userId!], "任务提醒", text);
console.log("\n结果：" + JSON.stringify(res));
