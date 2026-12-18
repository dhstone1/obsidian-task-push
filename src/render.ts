import type { Owner, RenderContext, TaskItem } from "./types";
import { PRIORITY_LABEL } from "./taskParser";
import { dayDiff, fmtTime, normalizeName, parseISODate, truncate, todayISO } from "./util";
import { applyTemplate, DEFAULT_FOOTER, DEFAULT_TEMPLATES } from "./templates";

function dueLabel(t: TaskItem, now: Date): string {
  if (!t.due) return "";
  if (t.overdueDays > 0) return ` 截止 ${t.due}（逾期 ${t.overdueDays} 天）`;
  if (t.due === todayISO(now)) return " 今天到期";
  return ` 截止 ${t.due}`;
}

function priorityLabel(t: TaskItem): string {
  const p = PRIORITY_LABEL[t.priority];
  return p ? ` [${p}]` : "";
}

export interface TaskStats {
  total: number;
  done: number;
  open: number;
  overdue: number;
  byOwner: { name: string; done: number; open: number; overdue: number }[];
  unassigned: { done: number; open: number; overdue: number };
}

export function statsOf(tasks: TaskItem[]): TaskStats {
  const map = new Map<string, { done: number; open: number; overdue: number }>();
  const un = { done: 0, open: 0, overdue: 0 };
  let done = 0;
  let open = 0;
  let overdue = 0;
  for (const t of tasks) {
    if (t.cancelled) continue;
    const key = t.owner || "*";
    if (!map.has(key)) map.set(key, { done: 0, open: 0, overdue: 0 });
    const bucket = key === "*" ? un : map.get(key)!;
    if (t.completed) { done++; bucket.done++; } else {
      open++; bucket.open++;
      if (t.overdueDays > 0) { overdue++; bucket.overdue++; }
    }
  }
  const byOwner = [...map.entries()]
    .filter(([k]) => k !== "*")
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.open + b.done - (a.open + a.done));
  return { total: done + open, done, open, overdue, byOwner, unassigned: un };
}

export function renderSummary(
  tasks: TaskItem[],
  ctx: RenderContext,
  title = "任务日报",
  tpl = DEFAULT_TEMPLATES.summary,
  footerTpl = DEFAULT_FOOTER
): string {
  const s = statsOf(tasks);
  const byOwner: string[] = [];
  if (s.byOwner.length === 0) byOwner.push("- 暂无负责人数据");
  for (const o of s.byOwner) {
    const extra = o.overdue > 0 ? `（逾期 ${o.overdue}）` : "";
    byOwner.push(`- ${o.name}：完成 ${o.done}，未完成 ${o.open}${extra}`);
  }
  if (s.unassigned.done + s.unassigned.open > 0) {
    const u = s.unassigned;
    byOwner.push(`- 未分配：完成 ${u.done}，未完成 ${u.open}${u.overdue > 0 ? `（逾期 ${u.overdue}）` : ""}`);
  }

  const doneToday = tasks.filter((t) => t.completed && t.doneAt === todayISO(ctx.now));
  const todayBlock: string[] = [];
  if (doneToday.length) {
    todayBlock.push("**今日完成**");
    for (const t of doneToday.slice(0, 15)) todayBlock.push(`- ${t.owner || "未分配"}：${truncate(t.text, 40)}`);
  }

  const overdue = tasks.filter((t) => !t.completed && !t.cancelled && t.overdueDays > 0);
  const overdueBlock: string[] = [];
  if (overdue.length) {
    overdueBlock.push("**逾期未完成**");
    for (const t of overdue.slice(0, 15)) {
      overdueBlock.push(`- ${t.owner || "未分配"}：${truncate(t.text, 40)} 截止 ${t.effDate || t.due}（逾期 ${t.overdueDays} 天）`);
    }
    if (overdue.length > 15) overdueBlock.push(`- …另有 ${overdue.length - 15} 项逾期任务`);
  }

  const footer = applyTemplate(footerTpl, { time: fmtTime(ctx.now), date: todayISO(ctx.now), title });
  return applyTemplate(tpl, {
    title,
    date: todayISO(ctx.now),
    time: fmtTime(ctx.now),
    footer,
    summaryLine: `总任务 ${s.total}｜已完成 ${s.done}｜未完成 ${s.open}｜逾期 ${s.overdue}`,
    total: String(s.total),
    done: String(s.done),
    open: String(s.open),
    overdue: String(s.overdue),
    byOwner: byOwner.join("\n"),
    todayDone: todayBlock.join("\n"),
    overdueList: overdueBlock.join("\n"),
  });
}

function digestVars(owner: string, list: TaskItem[], open: TaskItem[], ctx: RenderContext, maxItems: number, footerTpl: string) {
  const items = sortByStatus(list, ctx.now)
    .slice(0, maxItems)
    .map((t) => "• " + buildStatusItem(t, ctx.now, "none", undefined, false).line);
  const rest = open.length - items.length;
  return {
    owner,
    count: String(open.length),
    overdueCount: String(open.filter((t) => t.overdueDays > 0).length),
    items: items.join("\n"),
    more: rest > 0 ? `…还有 ${rest} 项，请到 Obsidian 查看` : "",
    date: todayISO(ctx.now),
    time: fmtTime(ctx.now),
    footer: applyTemplate(footerTpl, { time: fmtTime(ctx.now), date: todayISO(ctx.now), owner }),
  };
}

export function renderOwnerDigest(
  owner: string,
  tasks: TaskItem[],
  ctx: RenderContext,
  maxItems = 20,
  tpl = DEFAULT_TEMPLATES.assign,
  footerTpl = DEFAULT_FOOTER
): string {
  const open = tasks.filter((t) => !t.completed && !t.cancelled);
  const overdueCount = open.filter((t) => t.overdueDays > 0).length;
  const vars = digestVars(owner, open, open, ctx, maxItems, footerTpl);
  const overdueNote = overdueCount > 0 ? `（${overdueCount} 项已逾期）` : "";
  return applyTemplate(tpl, { ...vars, overdueNote, title: "任务提醒" });
}

export function renderOverdueDigest(
  owner: string,
  tasks: TaskItem[],
  ctx: RenderContext,
  maxItems = 20,
  tpl = DEFAULT_TEMPLATES.overdue,
  footerTpl = DEFAULT_FOOTER
): string {
  const open = tasks.filter((t) => !t.completed && !t.cancelled && t.overdueDays > 0);
  const vars = digestVars(owner, open, open, ctx, maxItems, footerTpl);
  return applyTemplate(tpl, { ...vars, overdueNote: "", title: "逾期提醒" });
}

export function groupByOwner(tasks: TaskItem[]): Map<string, TaskItem[]> {
  const map = new Map<string, TaskItem[]>();
  for (const t of tasks) {
    const k = t.owner || "";
    const key = k || "__unassigned__";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }
  return map;
}

export function findOwner(owners: Owner[], name: string): Owner | undefined {
  const k = name.trim().toLowerCase();
  return owners.find((o) => o.name.trim().toLowerCase() === k);
}
export type StatusLevel = "red" | "yellow" | "orange" | "gray";

export const STATUS_META: Record<StatusLevel, { emoji: string; rank: number; label: string }> = {
  red: { emoji: "🔴", rank: 0, label: "已逾期" },
  yellow: { emoji: "🟡", rank: 1, label: "今天到期" },
  orange: { emoji: "🟠", rank: 2, label: "7天内到期" },
  gray: { emoji: "⚪", rank: 3, label: "无期限" },
};

function mmdd(s: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[1]}-${m[2]}` : s;
}

export function statusLevelOf(t: TaskItem, now: Date): StatusLevel {
  if (t.overdueDays > 0) return "red";
  if (!t.effDate) return "gray";
  const d = parseISODate(t.effDate);
  if (!d) return "gray";
  const diff = dayDiff(d, now);
  if (diff === 0) return "yellow";
  if (diff > 0 && diff <= 7) return "orange";
  return "gray";
}

export interface StatusItem {
  task: TaskItem;
  level: StatusLevel;
  line: string;
}

export function buildStatusItem(
  t: TaskItem,
  now: Date,
  mentionStyle: "name" | "mobile" | "none" = "name",
  owner?: Owner,
  withOwner = true
): StatusItem {
  const level = statusLevelOf(t, now);
  const states: string[] = [];
  if (level === "red") states.push(`已逾期${mmdd(t.effDate || "")}`);
  else if (level === "yellow") states.push("今天到期");
  else if (level === "orange") {
    const d = parseISODate(t.effDate || "");
    states.push(`还有${d ? dayDiff(d, now) : 0}天到期`);
  } else if (!t.effDate) states.push("无期限");

  if (withOwner) {
    const ownerName = t.owner || "未分配";
    let mention = ownerName;
    if (mentionStyle === "name") mention = "@" + ownerName;
    else if (mentionStyle === "mobile" && owner && owner.mobile) mention = "@" + owner.mobile;
    states.push("负责：" + mention);
  }

  const inner = states.filter((s) => s !== "").join("，");
  const datePrefix = level === "red" ? "" : t.effDate ? ` ${t.effDate}` : "";
  const line = `${STATUS_META[level].emoji} ${t.text}${datePrefix}${inner ? `（${inner}）` : ""}`;
  return { task: t, level, line };
}

export function sortByStatus(tasks: TaskItem[], now: Date): TaskItem[] {
  return [...tasks].sort((a, b) => {
    const ra = STATUS_META[statusLevelOf(a, now)].rank;
    const rb = STATUS_META[statusLevelOf(b, now)].rank;
    if (ra !== rb) return ra - rb;
    return (a.effDate || "9999").localeCompare(b.effDate || "9999");
  });
}

function baseName(path: string): string {
  const f = path.split("/").pop() || path;
  return f.replace(/\.md$/i, "");
}

export interface StatusGroupResult {
  text: string;
  mentioned: string[];
  count: number;
}

export function renderStatusList(
  tasks: TaskItem[],
  ctx: RenderContext,
  title: string,
  opts: { mentionStyle?: "name" | "mobile" | "none"; owners?: Owner[]; template?: string } = {}
): StatusGroupResult {
  const mentionStyle = opts.mentionStyle || "name";
  const owners = opts.owners || [];
  const open = tasks.filter((t) => !t.completed && !t.cancelled && t.text.trim() !== "");

  const groups = new Map<string, { heading: string; file: string; items: StatusItem[]; rank: number; order: number }>();
  const mentioned = new Set<string>();
  let order = 0;

  for (const t of open) {
    const file = baseName(t.file);
    const heading = t.heading || "";
    const key = heading ? `${heading}||${file}` : file;
    const owner = owners.find((o) => normalizeName(o.name) === normalizeName(t.owner || "")) ;
    const item = buildStatusItem(t, ctx.now, mentionStyle, owner);
    if (owner && owner.mobile && t.owner) mentioned.add(owner.mobile);
    if (!groups.has(key)) {
      groups.set(key, { heading, file, items: [], rank: 9, order: order++ });
    }
    const g = groups.get(key)!;
    g.items.push(item);
    g.rank = Math.min(g.rank, STATUS_META[item.level].rank);
  }

  const sorted = [...groups.values()].sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.order - b.order));
  for (const g of sorted) {
    g.items.sort((a, b) => {
      const r = STATUS_META[a.level].rank - STATUS_META[b.level].rank;
      if (r !== 0) return r;
      return (a.task.effDate || "9999").localeCompare(b.task.effDate || "9999");
    });
  }

  const blocks: string[] = [];
  for (const g of sorted) {
    const inner: string[] = [g.heading ? `${g.heading}（${g.file}）` : g.file, ""];
    for (const item of g.items) inner.push(`• ${item.line}`);
    blocks.push(inner.join("\n"));
  }

  const text = applyTemplate(opts.template || DEFAULT_TEMPLATES.status, {
    title,
    date: todayISO(ctx.now),
    time: fmtTime(ctx.now),
    count: String(open.length),
    groups: blocks.join("\n"),
    footer: "",
  });

  return { text, mentioned: [...mentioned], count: open.length };
}