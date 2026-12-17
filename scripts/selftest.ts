import { readFileSync } from "node:fs";
import { parseFile, sortTasks } from "../src/taskParser";
import { groupByOwner, renderOwnerDigest, renderSummary, statsOf } from "../src/render";
import { parseRoster, ownersToCSV, mergeOwners } from "../src/roster";

const content = readFileSync("示例-任务.md", "utf8");
const res = parseFile("示例-任务.md", content);
const tasks = sortTasks(res.tasks);

console.log("=== 解析到任务 " + tasks.length + " 条 ===");
for (const t of tasks) {
  console.log([
    t.completed ? "[x]" : "[ ]",
    t.owner || "(未分配)",
    "| " + t.text.slice(0, 24),
    t.due ? "due=" + t.due : "",
    t.overdueDays ? "逾期" + t.overdueDays + "天" : "",
    t.priority !== "none" ? "P:" + t.priority : "",
    t.ownerConflicts.length ? "冲突:" + t.ownerConflicts.join("/") : "",
  ].filter(Boolean).join(" "));
}

const stats = statsOf(tasks);
console.log("\n=== 统计 ===");
console.log(JSON.stringify(stats));

const ctx = { now: new Date(2026, 11, 17, 18, 30), vaultName: "test" };
console.log("\n=== 汇总 ===");
console.log(renderSummary(tasks, ctx));

console.log("\n=== 分派 ===");
for (const [name, list] of groupByOwner(tasks)) {
  if (!name || name === "__unassigned__") continue;
  console.log("---");
  console.log(renderOwnerDigest(name, list.filter((t) => !t.completed), ctx, 20));
}

console.log("\n=== 名册 CSV ===");
const csv = ["姓名,手机号,钉钉用户ID,部门,是否启用,备注", "张三,13800000000,manager1234,研发,是,", "李四,13900000000,,产品,是,仅群@", "*,,,,是,兜底"];
const parsed = parseRoster(csv.join("\n"));
console.log("识别 " + parsed.owners.length + " 人；问题：" + (parsed.errors.length ? parsed.errors.join(" / ") : "无"));
console.log(ownersToCSV(parsed.owners));
const merged = mergeOwners(parsed.owners, [{ name: "张 三", mobile: "13511112222", enabled: true }], "update");
console.log("合并(update) => 新增" + merged.added + " 更新" + merged.updated + " 共" + merged.owners.length);

console.log("\n=== TSV 导入 ===");
const tsv = "姓名\t手机号\tuserid\n王五\t13700000000\twangwu001";
console.log(JSON.stringify(parseRoster(tsv).owners));
