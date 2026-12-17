import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const vault = process.argv[2];
if (!vault) {
  console.error("用法: node scripts/install.mjs \"E:\\path\\to\\vault\"");
  process.exit(1);
}
if (!existsSync(join(vault, ".obsidian"))) {
  console.error("不是有效的 Obsidian 库（缺少 .obsidian 目录）: " + vault);
  process.exit(1);
}

const dest = join(vault, ".obsidian", "plugins", "task-push-dingtalk");
mkdirSync(dest, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) {
  cpSync(f, join(dest, f));
  console.log("已复制 " + f);
}

const listFile = join(vault, ".obsidian", "community-plugins.json");
let list = [];
try { list = JSON.parse(readFileSync(listFile, "utf8")); } catch { list = []; }
if (!Array.isArray(list)) list = [];
if (!list.includes("task-push-dingtalk")) {
  list.push("task-push-dingtalk");
  writeFileSync(listFile, JSON.stringify(list, null, 2), "utf8");
  console.log("已在 community-plugins.json 中启用");
} else {
  console.log("插件已在启用列表中");
}
console.log("\n完成。重启 Obsidian 或执行「重新加载应用」，然后在设置中打开「任务助手（钉钉）」。");
