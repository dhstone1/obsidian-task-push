import { readFileSync } from "node:fs";
import { parseFile, sortTasks } from "../src/taskParser";
import { renderOwnerDigest, renderSummary, groupByOwner } from "../src/render";
import { sendGroupMarkdown } from "../src/dingtalk";
import type { Channel } from "../src/types";

const ch: Channel = {
  id: "demo",
  name: "研发群",
  type: "group",
  webhook: process.env.DT_WEBHOOK!,
  secret: process.env.DT_SECRET!,
  enabled: true,
};

const content = readFileSync("示例-任务.md", "utf8");
const tasks = sortTasks(parseFile("示例-任务.md", content).tasks);
const ctx = { now: new Date(), vaultName: "demo" };

console.log("[1] 发送汇总报告（插件代码路径 + 加签）…");
const summary = renderSummary(tasks, ctx, "任务日报");
console.log(await sendGroupMarkdown(ch, "任务日报", summary));

await new Promise((r) => setTimeout(r, 3000));

console.log("[2] 发送张三的分派提醒（含 @手机号）…");
const zs = groupByOwner(tasks).get("张三") || [];
const text = renderOwnerDigest("张三", zs.filter((t) => !t.completed), ctx, 20);
const res = await sendGroupMarkdown(ch, "任务提醒", text + "\n\n@13800000000", { mobiles: ["13800000000"] });
console.log(res);
