const g = globalThis as unknown as Record<string, unknown>;
if (!g.window) g.window = globalThis;

export async function requestUrl(req: { url: string; method?: string; headers?: Record<string, string>; body?: string; throw?: boolean }) {
  const res = await fetch(req.url, { method: req.method || "GET", headers: req.headers, body: req.body });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, text, json, headers: {} as Record<string, string> };
}
export class Notice { constructor(_m: string, _t?: number) {} }
export class Modal {}
export class Plugin {}
export class PluginSettingTab {}
export class Setting {}
export class App {}
export class TFile {}
