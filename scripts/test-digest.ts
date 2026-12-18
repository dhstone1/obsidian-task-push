import { parseFile } from "../src/taskParser";
import { renderOwnerDigest, renderOverdueDigest, renderStatusList, sortByStatus } from "../src/render";

const doc = [
  "- [ ] 是否三方，同步账号配置 @{2026-12-17}-李亚峰",
  "- [ ] 质差数据-刘斌 🛫 2026-12-17",
  "- [ ] 刘斌-增加问题类型⏳ 2026-12-18",
  "- [ ] 三天后到期的事 @刘斌 📅 2026-12-21",
  "- [ ] 没有日期的事 @刘斌",
].join("\n");

const tasks = parseFile("工作/进度.md", doc, new Date(2026, 11, 18), { rosterNames: ["刘斌", "李亚峰"] }).tasks;
const ctx = { now: new Date(2026, 11, 18, 9, 45), vaultName: "v" };

const liu = sortByStatus(tasks.filter((t) => t.owner === "刘斌" && !t.completed), ctx.now);
console.log("=== 个人提醒（刘斌）===");
console.log(renderOwnerDigest("刘斌", liu, ctx, 20));

const li = sortByStatus(tasks.filter((t) => t.owner === "李亚峰"), ctx.now);
console.log("\n=== 个人提醒（李亚峰）===");
console.log(renderOwnerDigest("李亚峰", li, ctx, 20));

console.log("\n=== 逾期提醒 ===");
console.log(renderOverdueDigest("刘斌", liu, ctx, 20));

console.log("\n=== 状态清单 ===");
console.log(renderStatusList(tasks, ctx, "无线工作进度", { mentionStyle: "name", owners: [] }).text);
