import { parseFile } from "../src/taskParser";
import { renderOwnerDigest, renderStatusList, renderSummary } from "../src/render";
import { DEFAULT_TEMPLATES } from "../src/templates";

const doc = [
  "- [ ] 质差数据-刘斌 🛫 2026-12-17",
  "- [ ] 刘斌-增加问题类型⏳ 2026-12-18",
  "- [ ] 三天后到期的事 @刘斌 📅 2026-12-21",
].join("\n");
const tasks = parseFile("工作/进度.md", doc, new Date(2026, 11, 18), { rosterNames: ["刘斌"] }).tasks;
const ctx = { now: new Date(2026, 11, 18, 16, 30), vaultName: "v" };
const liu = tasks.filter((t) => t.owner === "刘斌");

console.log("=== 默认模板 · 个人提醒 ===");
console.log(renderOwnerDigest("刘斌", liu, ctx, 20));

console.log("\n=== 默认模板 · 汇总 ===");
console.log(renderSummary(tasks, ctx, "任务日报"));

console.log("\n=== 默认模板 · 状态清单 ===");
console.log(renderStatusList(tasks, ctx, "无线工作进度", { owners: [] }).text);

console.log("\n=== 自定义模板 · 个人提醒 ===");
const custom = [
  "【待办】{{owner}} 共 {{count}} 条{{overdueNote}}",
  "",
  "{{items}}",
  "{{more}}",
  "",
  "请于今日 18:00 前反馈。",
  "{{footer}}",
].join("\n");
console.log(renderOwnerDigest("刘斌", liu, ctx, 20, custom, "（自动发送 · {{time}}）"));
