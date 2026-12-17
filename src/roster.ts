import type { Owner } from "./types";
import { normalizeName } from "./util";

const HEADER_ALIASES: Record<string, keyof Owner> = {
  姓名: "name", 名字: "name", name: "name", 负责人: "name", 人员: "name",
  手机号: "mobile", 手机: "mobile", mobile: "mobile", 电话: "mobile", 联系方式: "mobile",
  "钉钉用户id": "userId", "钉钉用户ID": "userId", userid: "userId", "用户id": "userId", dinguserid: "userId",
  部门: "dept", 团队: "dept", dept: "dept",
  是否启用: "enabled", 启用: "enabled", enabled: "enabled", 状态: "enabled",
  备注: "note", note: "note", remark: "note",
};

function normalizeHeader(h: string): string {
  return h.replace(/\s|\uFEFF/g, "");
}

export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const firstLine = clean.split("\n", 1)[0] || "";
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"') {
        if (clean[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; }
      } else cell += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === delimiter) { row.push(cell); cell = ""; continue; }
    if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    cell += c;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

export interface RosterParseResult {
  owners: Owner[];
  errors: string[];
  mappedHeaders: string[];
}

export function parseRoster(text: string): RosterParseResult {
  const rows = parseDelimited(text);
  const errors: string[] = [];
  if (rows.length === 0) return { owners: [], errors: ["内容为空"], mappedHeaders: [] };

  const header = rows[0].map(normalizeHeader);
  const map: (keyof Owner | null)[] = header.map((h) => {
    const hit = HEADER_ALIASES[h] || HEADER_ALIASES[h.toLowerCase()];
    return hit || null;
  });
  if (!map.includes("name")) {
    return { owners: [], errors: ["未找到「姓名」列，请检查表头（需包含：姓名,手机号,钉钉用户ID,部门,是否启用,备注）"], mappedHeaders: header };
  }

  const owners: Owner[] = [];
  for (let i = 1; i < rows.length; i++) {
    const raw = rows[i];
    const o: Owner = { name: "", enabled: true };
    for (let c = 0; c < map.length; c++) {
      const key = map[c];
      if (!key) continue;
      const val = (raw[c] || "").trim();
      if (key === "enabled") {
        o.enabled = !/^(否|false|0|no|停用)$/i.test(val);
      } else if (key === "name") {
        o.name = val;
      } else {
        (o as unknown as Record<string, string>)[key] = val;
      }
    }
    if (!o.name) continue;
    if (o.name !== "*" && !o.mobile && !o.userId) {
      errors.push(`第 ${i + 1} 行「${o.name}」缺少手机号与钉钉用户ID，将只能出现在汇总中`);
    }
    owners.push(o);
  }

  const seen = new Map<string, number>();
  for (const o of owners) {
    const k = normalizeName(o.name);
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  for (const [k, n] of seen) if (n > 1) errors.push(`姓名「${k}」重复 ${n} 次，导入后将只保留最后一条`);

  return { owners, errors, mappedHeaders: header };
}

export function ownersToCSV(owners: Owner[]): string {
  const esc = (s: string | undefined) => {
    const v = s ?? "";
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const lines = ["姓名,手机号,钉钉用户ID,部门,是否启用,备注"];
  for (const o of owners) {
    lines.push([o.name, o.mobile, o.userId, o.dept, o.enabled ? "是" : "否", o.note].map(esc).join(","));
  }
  return lines.join("\n");
}

export type MergePolicy = "add" | "update" | "replace";

export function mergeOwners(existing: Owner[], incoming: Owner[], policy: MergePolicy): { owners: Owner[]; added: number; updated: number } {
  if (policy === "replace") return { owners: dedupe(incoming), added: incoming.length, updated: 0 };
  const result = existing.map((o) => ({ ...o }));
  const index = new Map<string, number>();
  result.forEach((o, i) => index.set(normalizeName(o.name), i));
  let added = 0;
  let updated = 0;
  for (const inc of incoming) {
    const k = normalizeName(inc.name);
    const at = index.get(k);
    if (at === undefined) {
      result.push({ ...inc });
      index.set(k, result.length - 1);
      added++;
    } else if (policy === "update") {
      result[at] = { ...result[at], ...inc, name: result[at].name };
      updated++;
    }
  }
  return { owners: result, added, updated };
}

function dedupe(list: Owner[]): Owner[] {
  const m = new Map<string, Owner>();
  for (const o of list) m.set(normalizeName(o.name), o);
  return [...m.values()];
}
