import { dwsIdentity, dwsSendMarkdown, dwsInstalled } from "../src/dws";

console.log("installed:", dwsInstalled());
const id = await dwsIdentity();
console.log("identity:", JSON.stringify(id));
if (!id.authenticated || !id.userId) process.exit(1);

console.log("\n发送测试（发给自己）…");
const res = await dwsSendMarkdown(id.userId, ["**任务助手 · 个人账号通道**", "", "> 这条消息由插件通过钉钉 CLI 以你本人账号发送。", "", "时间：" + new Date().toLocaleString("zh-CN")].join("\n"), false);
console.log("result:", JSON.stringify(res));
