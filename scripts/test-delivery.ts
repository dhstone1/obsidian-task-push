import { parseFile } from "../src/taskParser";
import { renderOwnerDigest } from "../src/render";

// 模拟：投递方式 group，但只有 self 通道
const plan = {
  id: "p1", name: "每日待办提醒", type: "assign" as const,
  schedule: { mode: "daily" as const, days: [], time: "09:30", skipWeekend: false },
  scope: { mode: "vault" as const, folders: [], tags: [], excludeFolders: [], excludeTags: [] },
  delivery: "group" as const, channelIds: ["self1"], maxItemsPerPerson: 20,
  sendWhenEmpty: false, unassigned: "ignore" as const, enabled: true,
};

const doc = ["- [ ] 质差数据-刘斌 🛫 2026-12-17", "- [ ] 复测-刘斌 📅 2026-12-25"].join("\n");
const tasks = parseFile("w.md", doc, new Date(2026, 11, 21), { rosterNames: ["刘斌"] }).tasks;
const ctx = { now: new Date(2026, 11, 21, 18, 15), vaultName: "v" };
console.log(renderOwnerDigest("刘斌", tasks, ctx, 20));
console.log("\n计划投递方式:", plan.delivery, "| 通道:", plan.channelIds.join(","));
console.log("预期行为：无群通道 → 自动降级为私聊，并在日志注明");
