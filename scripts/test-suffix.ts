import { parseFile } from "../src/taskParser";

const doc = [
  "- [ ] 提交季度报表 📅 2026-12-15 @刘斌",
  "- [ ] 评审接口文档 负责人：何朋",
  "- [ ] 联系供应商 #刘斌",
  "- [ ] 整理反馈 @王五",
  "- [ ] 发邮件给 a@b.com 确认",
  "- [ ] 常规任务",
].join("\n");

const roster = ["刘斌", "何朋"];
console.log("=== 行尾识别（有行尾识别 + 名册）===");
for (const t of parseFile("x.md", doc, new Date(), { rosterNames: roster }).tasks) {
  console.log(JSON.stringify({ text: t.text, owner: t.owner, src: t.ownerSource, tags: t.tags }));
}
