import { readFileSync } from "node:fs";
const p = "E:/00_个人档案与日常/Obsidian库/网络优化/那年那事/07无线工作进度/极简通知.md";
const line = readFileSync(p, "utf8").split(/\r?\n/)[10];
console.log(JSON.stringify(line));
console.log([...line].map((c, i) => i + ":" + c + "(U+" + c.codePointAt(0)!.toString(16) + ")").join(" "));
