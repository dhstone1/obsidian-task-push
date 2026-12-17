import { parseFile } from "../src/taskParser";
import { renderOwnerDigest } from "../src/render";
import { sendGroupMarkdown } from "../src/dingtalk";
import type { Channel } from "../src/types";

const ch: Channel = {
  id: "c1", name: "研发群", type: "group",
  webhook: process.env.DT_WEBHOOK!, secret: process.env.DT_SECRET!, enabled: true,
};

const doc = [
  "- [ ] 提交季度报表 📅 2026-12-15 #owner/刘斌 ⏫",
  "- [ ] 评审接口文档 📅 2026-12-18 #owner/刘斌",
  "- [ ] 联系供应商 #owner/何朋",
].join("\n");

const tasks = parseFile("test.md", doc).tasks;
const ctx = { now: new Date(), vaultName: "demo" };

const liu = tasks.filter((t) => t.owner === "刘斌");
const text = renderOwnerDigest("刘斌", liu, ctx, 20);
const mobile = "18603212971";
const res = await sendGroupMarkdown(ch, "任务提醒", text + "\n\n@" + mobile, { mobiles: [mobile] });
console.log("刘斌 @测试:", res);
