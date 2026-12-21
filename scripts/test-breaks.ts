import { parseFile } from "../src/taskParser";
import { renderOwnerDigest } from "../src/render";

const doc = [
  "- [ ] 邻区问题工单 📅 2026-12-03 @亚峰",
  "- [ ] 工单迭代进展 📅 2026-12-04 @亚峰",
  "- [ ] 自动配置流程 📅 2026-12-14 @亚峰",
  "- [ ] 设备流程 📅 2026-12-22 @亚峰",
  "- [ ] GIS地图对接 @亚峰",
].join("\n");
const tasks = parseFile("w.md", doc, new Date(2026, 11, 21), { rosterNames: ["亚峰"] }).tasks;
const ctx = { now: new Date(2026, 11, 21, 18, 30), vaultName: "v" };
const out = renderOwnerDigest("亚峰", tasks, ctx, 20);
console.log("=== 渲染结果（行尾用 · 标出）===");
for (const line of out.split("\n")) console.log(JSON.stringify(line));
