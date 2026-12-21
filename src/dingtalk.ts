import { requestUrl } from "obsidian";
import { dwsSelfTest } from "./dws";
import type { Channel, SendResult } from "./types";

const tokenCache = new Map<string, { token: string; expireAt: number }>();
const lastSendAt = new Map<string, number[]>();

export const GROUP_LIMIT_PER_MIN = 20;

export function explainCode(code: string | number, msg?: string): string {
  const map: Record<string, string> = {
    "0": "成功",
    "300001": "access_token 无效或已过期，请检查 Client ID / Secret",
    "310000": "安全设置校验失败：可能是加签密钥错误，或未包含自定义关键词",
    "400001": "参数错误，请检查 robotCode 与 userIds",
    "130101": "发送太快被限流，请降低频率",
    "400101": "机器人不存在或未启用",
    "60011": "无权限调用该接口，请检查应用权限申请",
    "invalidParameter": "参数错误",
  };
  const key = String(code);
  return map[key] ? `${map[key]}（${code}${msg ? " " + msg : ""}）` : `${msg || "未知错误"}（${code}）`;
}

export async function hmacSha256Base64(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await window.crypto.subtle.sign("HMAC", key, enc.encode(message));
  const bytes = new Uint8Array(sig);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export async function buildGroupUrl(ch: Channel): Promise<string> {
  let url = (ch.webhook || "").trim();
  if (!url) throw new Error("未配置 Webhook 地址");
  if (ch.secret) {
    const ts = Date.now();
    const raw = await hmacSha256Base64(ch.secret, ts + "\n" + ch.secret);
    url += (url.includes("?") ? "&" : "?") + "timestamp=" + ts + "&sign=" + encodeURIComponent(raw);
  }
  return url;
}

function ensureKeyword(text: string, keyword?: string): string {
  const k = (keyword || "").trim();
  if (!k || text.includes(k)) return text;
  return text + "\n\n" + k;
}

async function throttle(key: string, perMinute: number): Promise<void> {
  const now = Date.now();
  const list = (lastSendAt.get(key) || []).filter((t) => now - t < 60000);
  lastSendAt.set(key, list);
  if (list.length >= perMinute) {
    const wait = 60000 - (now - list[0]) + 200;
    await new Promise((r) => window.setTimeout(r, wait));
  }
  const after = (lastSendAt.get(key) || []).filter((t) => Date.now() - t < 60000);
  after.push(Date.now());
  lastSendAt.set(key, after);
}

export interface AtOptions {
  mobiles?: string[];
  userIds?: string[];
  isAtAll?: boolean;
}

export async function sendGroupMarkdown(ch: Channel, title: string, text: string, at: AtOptions = {}): Promise<SendResult> {
  try {
    await throttle(ch.id, GROUP_LIMIT_PER_MIN);
    const url = await buildGroupUrl(ch);
    const payload: Record<string, unknown> = {
      msgtype: "markdown",
      markdown: { title, text: ensureKeyword(text, ch.keyword) },
    };
    const atBody: Record<string, unknown> = {};
    if (at.mobiles && at.mobiles.length) atBody.atMobiles = at.mobiles;
    if (at.userIds && at.userIds.length) atBody.atUserIds = at.userIds;
    if (at.isAtAll) atBody.isAtAll = true;
    if (Object.keys(atBody).length) payload.at = atBody;

    const res = await requestUrl({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      throw: false,
    });
    const data = res.json as { errcode?: number; errmsg?: string };
    if (data && data.errcode === 0) return { ok: true, code: "0", message: "ok" };
    return { ok: false, code: String(data?.errcode ?? res.status), message: explainCode(data?.errcode ?? res.status, data?.errmsg) };
  } catch (e) {
    return { ok: false, code: "network", message: "网络请求失败：" + String(e instanceof Error ? e.message : e) };
  }
}

export async function getAppToken(ch: Channel): Promise<string> {
  const cached = tokenCache.get(ch.id);
  if (cached && cached.expireAt > Date.now() + 60000) return cached.token;
  const res = await requestUrl({
    url: "https://api.dingtalk.com/v1.0/oauth2/accessToken",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appKey: ch.clientId, appSecret: ch.clientSecret }),
    throw: false,
  });
  const data = res.json as { accessToken?: string; expireIn?: number; code?: string; message?: string };
  if (!data?.accessToken) {
    throw new Error(explainCode(data?.code || res.status, data?.message));
  }
  tokenCache.set(ch.id, { token: data.accessToken, expireAt: Date.now() + (data.expireIn || 7200) * 1000 });
  return data.accessToken;
}

export async function resolveUserIdByMobile(ch: Channel, mobile: string): Promise<{ ok: boolean; userId?: string; message?: string }> {
  const m = (mobile || "").trim();
  if (!m) return { ok: false, message: "手机号为空" };
  if (!ch.clientId || !ch.clientSecret) return { ok: false, message: "缺少企业内部应用的 Client ID / Secret" };
  try {
    const token = await getAppToken(ch);
    const res = await requestUrl({
      url: "https://oapi.dingtalk.com/topapi/v2/user/getbymobile?access_token=" + encodeURIComponent(token),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobile: m, support_exclusive_account_search: true }),
      throw: false,
    });
    const data = res.json as {
      errcode?: number;
      errmsg?: string;
      result?: { userid?: string; name?: string };
    };
    if (data && data.errcode === 0 && data.result && data.result.userid) {
      return { ok: true, userId: data.result.userid };
    }
    return { ok: false, message: explainCode(data?.errcode ?? res.status, data?.errmsg) };
  } catch (e) {
    return { ok: false, message: "查询失败：" + String(e instanceof Error ? e.message : e) };
  }
}

export async function sendAppMarkdown(ch: Channel, userIds: string[], title: string, text: string): Promise<SendResult> {
  if (!userIds.length) return { ok: false, code: "no-receiver", message: "没有可用的钉钉用户ID" };
  try {
    const token = await getAppToken(ch);
    const res = await requestUrl({
      url: "https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-acs-dingtalk-access-token": token,
      },
      body: JSON.stringify({
        robotCode: ch.robotCode,
        userIds,
        msgKey: "sampleMarkdown",
        msgParam: JSON.stringify({ title, text }),
      }),
      throw: false,
    });
    const data = res.json as { code?: string; message?: string; processQueryKey?: string };
    if (res.status >= 200 && res.status < 300 && !data?.code) return { ok: true, code: "0", message: "ok" };
    return { ok: false, code: String(data?.code ?? res.status), message: explainCode(data?.code ?? res.status, data?.message) };
  } catch (e) {
    return { ok: false, code: "network", message: "网络请求失败：" + String(e instanceof Error ? e.message : e) };
  }
}

export async function testChannel(ch: Channel, testUserIds: string[] = []): Promise<SendResult> {
  const title = "任务助手 · 连通性测试";
  const text = ["### 任务助手 · 连通性测试", "", "> 收到这条消息说明通道配置可用。", "", "时间：" + new Date().toLocaleString("zh-CN")].join("\n");
  if (ch.type === "group") return sendGroupMarkdown(ch, title, text);
  if (ch.type === "app") {
    if (!ch.clientId || !ch.clientSecret) {
      return { ok: false, code: "no-credential", message: "请先填写 Client ID 与 Client Secret" };
    }
    const uid = testUserIds.filter(Boolean)[0];
    if (!uid) {
      return { ok: false, code: "no-receiver", message: "企业内部应用需要至少一个人填好了「钉钉用户ID」作为测试接收人" };
    }
    return sendAppMarkdown(ch, [uid], title, text);
  }
  if (ch.type === "self") {
    return await dwsSelfTest(ch.aiTag === true);
  }
  return { ok: false, code: "unknown", message: "未知通道类型" };
}