import { readdirSync, readFileSync, readFileSync as rf, statSync } from "node:fs";
import { join } from "node:path";
import { parseFile } from "../src/taskParser";
import { groupByOwner, renderOwnerDigest } from "../src/render";

const vault = process.argv[2];
const cfgPath = join(vault, ".obsidian/plugins/task-push-dingtalk/data.json");
const cfg = JSON.parse(rf(cfgPath, "utf8"));
const rosterNames: string[] = (cfg.owners || []).map((o: any) => o.name);
const rules: any[] = cfg.ownerRules || [];

const files: string[] = [];
function walk(dir: string, depth = 0) {
  if (depth > 8) return;
  let entries: string[] = [];
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    if ([".obsidian", ".trash", ".git", "node_modules"].includes(e)) continue;
    const p = join(dir, e);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, depth + 1);
    else if (e.endsWith(".md")) files.push(p);
  }
}
walk(vault);

const normTag = (t: string) => (t.startsWith("#") ? t : "#" + t).toLowerCase();
const normPath = (p: string) => (p || "").replace(/^\/+|\/+$/g, "");
function ruleOwner(fp: string, tt: string[], ft: string[]) {
  const fh = rules.filter((r) => r.type === "folder" && r.owner && normPath(r.value))
    .filter((r) => { const p = normPath(r.value); return fp === p || fp.startsWith(p + "/"); })
    .sort((a, b) => normPath(b.value).length - normPath(a.value).length);
  if (fh.length) return fh[0].owner;
  const th = rules.filter((r) => r.type === "tag" && r.owner && (r.value || "").trim())
    .filter((r) => { const g = normTag(r.value.trim()); return tt.includes(g) || ft.includes(g); });
  return th.length ? th[0].owner : undefined;
}

const all: any[] = [];
for (const f of files) {
  let content = "";
  try { content = readFileSync(f, "utf8"); } catch { continue; }
  const rel = f.replace(vault, "").replace(/\\/g, "/").replace(/^\//, "");
  const parsed = parseFile(rel, content, new Date(), { rosterNames, suffixOwner: true });
  const fileTags = parsed.frontmatterTags.map(normTag);
  for (const t of parsed.tasks) {
    if (t.completed || t.cancelled) continue;
    if (t.text.trim() === "") continue;
    const tt = t.tags.map(normTag);
    if (!t.owner) {
      const o = ruleOwner(rel, tt, fileTags);
      if (o) { t.owner = o; }
    }
    all.push(t);
  }
}

const known = new Set(rosterNames.map((n: string) => n.replace(/\s/g, "").toLowerCase()));
for (const t of all) {
  if (t.owner && known.size > 0 && !known.has(t.owner.replace(/\s/g, "").toLowerCase())) {
    t.ownerUnknown = t.owner;
    t.owner = undefined;
  }
}

const grouped = groupByOwner(all);
const unassigned = grouped.get("__unassigned__") || [];
grouped.delete("__unassigned__");

console.log("未完成且非空任务: " + all.length);
console.log("已归属: " + (all.length - unassigned.length) + "，未分配: " + unassigned.length);
const ctx = { now: new Date(), vaultName: "v" };
for (const [name, list] of grouped) {
  console.log("\n========== 发给 " + name + "（" + list.length + " 项） ==========");
  console.log(renderOwnerDigest(name, list, ctx, 20));
}
console.log("\n========== 未分配（不会发送）" + unassigned.length + " 项 ==========");
for (const t of unassigned) console.log("  - " + t.text + "   [" + t.file + ":" + t.line + "]");
const unknown = all.filter((t: any) => t.ownerUnknown).map((t: any) => t.ownerUnknown + "@" + t.file);
if (unknown.length) console.log("\n名册外姓名: " + JSON.stringify([...new Set(unknown)]));
