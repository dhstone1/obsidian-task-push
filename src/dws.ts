import { spawn } from "child_process";
import { existsSync } from "fs";
import { join } from "path";
import type { SendResult } from "./types";

const DWS_JS = join(process.env.APPDATA || "", "npm", "node_modules", "dingtalk-workspace-cli", "bin", "dws.js");

export function dwsInstalled(): boolean {
  try { return existsSync(DWS_JS); } catch { return false; }
}

interface RunResult {
  code: number;
  json: Record<string, unknown> | null;
  raw: string;
}

function runDws(args: string[], timeoutMs = 30000): Promise<RunResult> {
  return new Promise((resolve) => {
    if (!dwsInstalled()) {
      resolve({ code: -2, json: null, raw: "未找到钉钉 CLI（dws）。请先执行 npm install -g dingtalk-workspace-cli" });
      return;
    }
    let settled = false;
    const child = spawn("node", [DWS_JS, ...args], { windowsHide: true });
    let out = "";
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch { /* ignore */ }
      resolve({ code: -3, json: null, raw: "钉钉 CLI 超时" });
    }, timeoutMs);
    child.stdout?.on("data", (d) => (out += String(d)));
    child.stderr?.on("data", (d) => (out += String(d)));
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -4, json: null, raw: "启动钉钉 CLI 失败：" + e.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      let json: Record<string, unknown> | null = null;
      const start = out.indexOf("{");
      if (start >= 0) {
        try { json = JSON.parse(out.slice(start)) as Record<string, unknown>; } catch { json = null; }
      }
      resolve({ code: code === null ? -1 : code, json, raw: out });
    });
  });
}

export interface DwsIdentity {
  authenticated: boolean;
  userName?: string;
  userId?: string;
  corpName?: string;
}

export async function dwsIdentity(): Promise<DwsIdentity> {
  const res = await runDws(["auth", "status", "--format", "json"], 20000);
  const j = res.json as { authenticated?: boolean; user_name?: string; user_id?: string; corp_name?: string } | null;
  return {
    authenticated: Boolean(j && j.authenticated),
    userName: j?.user_name,
    userId: j?.user_id,
    corpName: j?.corp_name,
  };
}

export async function dwsSendMarkdown(userId: string, markdown: string, aiTag = false): Promise<SendResult> {
  if (!userId) return { ok: false, code: "no-user", message: "缺少接收人 userId" };
  const args = [
    "chat", "+messages-send",
    "--identity", "user",
    "--user", userId,
    "--markdown", markdown,
    "--ai-tag", aiTag ? "true" : "false",
    "-y",
    "--format", "json",
  ];
  const res = await runDws(args, 45000);
  if (res.code === 0 && res.json && res.json.ok === true) {
    return { ok: true, code: "0", message: "ok" };
  }
  let msg = res.raw.slice(0, 200);
  try {
    const err = (res.json as { error?: { message?: string; code?: number; category?: string } } | null)?.error;
    if (err) msg = `${err.message || err.category || "错误"}（${err.code ?? res.code}）`;
  } catch { /* ignore */ }
  return { ok: false, code: String(res.code), message: msg };
}

export async function dwsSelfTest(aiTag = false): Promise<SendResult> {
  const id = await dwsIdentity();
  if (!id.authenticated || !id.userId) {
    return { ok: false, code: "not-logged-in", message: "钉钉 CLI 未登录，请先在终端执行 dws auth login" };
  }
  const text = ["**任务助手 · 个人账号测试**", "", "> 这条消息由你本人的账号发出。", "", "时间：" + new Date().toLocaleString("zh-CN")].join("\n");
  return dwsSendMarkdown(id.userId, text, aiTag);
}
