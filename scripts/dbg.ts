import { readFileSync } from "node:fs";
import { parseFile } from "../src/taskParser";
const p = "E:/00_个人档案与日常/Obsidian库/网络优化/那年那事/07无线工作进度/极简通知.md";
const content = readFileSync(p, "utf8");
for (const opt of [{}, { rosterNames: ["刘斌", "何朋"] }]) {
  console.log("=== opts:", JSON.stringify(opt));
  for (const t of parseFile("x.md", content, new Date(2026, 11, 18), opt).tasks) {
    console.log(JSON.stringify({ text: t.text, owner: t.owner, src: t.ownerSource, eff: t.effDate, heading: t.heading, over: t.overdueDays, done: t.completed }));
  }
}
