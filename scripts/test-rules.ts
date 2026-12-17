import { parseFile } from "../src/taskParser";
import type { OwnerRule } from "../src/types";

const rules: OwnerRule[] = [
  { type: "folder", value: "工作", owner: "默认人" },
  { type: "folder", value: "工作/刘斌", owner: "刘斌" },
  { type: "tag", value: "#何朋", owner: "何朋" },
];

function normTag(t: string) { return (t.startsWith("#") ? t : "#" + t).toLowerCase(); }
function normPath(p: string) { return (p || "").replace(/^\/+|\/+$/g, ""); }

function ruleOwner(filePath: string, taskTags: string[], fileTags: string[], rules: OwnerRule[]): string | undefined {
  const folderHits = rules.filter((r) => r && r.type === "folder" && r.owner && normPath(r.value) !== "")
    .filter((r) => { const p = normPath(r.value); return filePath === p || filePath.startsWith(p + "/"); })
    .sort((a, b) => normPath(b.value).length - normPath(a.value).length);
  if (folderHits.length) return folderHits[0].owner;
  const tagHits = rules.filter((r) => r && r.type === "tag" && r.owner && (r.value || "").trim() !== "")
    .filter((r) => { const tag = normTag(r.value.trim()); return taskTags.includes(tag) || fileTags.includes(tag); });
  if (tagHits.length) return tagHits[0].owner;
  return undefined;
}

const cases: [string, string[], string[]][] = [
  ["工作/刘斌/周报.md", [], []],
  ["工作/其他/杂项.md", [], []],
  ["其他/笔记.md", [], []],
  ["其他/笔记.md", ["#何朋"], []],
  ["其他/笔记.md", [], ["#何朋"]],
];

for (const [f, tt, ft] of cases) {
  console.log(f, JSON.stringify(tt), JSON.stringify(ft), "=>", ruleOwner(f, tt.map(normTag), ft.map(normTag), rules));
}
