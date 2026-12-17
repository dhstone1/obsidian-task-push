import type { Owner, RenderContext, TaskItem } from "./types";
import { PRIORITY_LABEL } from "./taskParser";
import { fmtTime, truncate, todayISO } from "./util";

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

export function renderSummary(tasks: TaskItem[], ctx: RenderContext, title = "任务日报"): string {
  const s = statsOf(tasks);
  const lines: string[] = [];
  lines.push(`### ${title} ${todayISO(ctx.now)}`);
  lines.push("");
  lines.push(`> 总任务 ${s.total}｜已完成 ${s.done}｜未完成 ${s.open}｜逾期 ${s.overdue}`);
  lines.push("");
  lines.push("**按人汇总**");
  if (s.byOwner.length === 0) lines.push("- 暂无负责人数据");
  for (const o of s.byOwner) {
    const extra = o.overdue > 0 ? `（逾期 ${o.overdue}）` : "";
    lines.push(`- ${o.name}：完成 ${o.done}，未完成 ${o.open}${extra}`);
  }
  if (s.unassigned.done + s.unassigned.open > 0) {
    lines.push(`- 未分配：完成 ${s.unassigned.done}，未完成 ${s.unassigned.open}${s.unassigned.overdue > 0 ? `（逾期 ${s.unassigned.overdue}）` : ""}`);
  }

  const doneToday = tasks.filter((t) => t.completed && t.doneAt === todayISO(ctx.now));
  if (doneToday.length) {
    lines.push("");
    lines.push("**今日完成**");
    for (const t of doneToday.slice(0, 15)) lines.push(`- ${t.owner || "未分配"}：${truncate(t.text, 40)}`);
  }

  const overdue = tasks.filter((t) => !t.completed && !t.cancelled && t.overdueDays > 0);
  if (overdue.length) {
    lines.push("");
    lines.push("**逾期未完成**");
    for (const t of overdue.slice(0, 15)) {
      lines.push(`- ${t.owner || "未分配"}：${truncate(t.text, 40)} 截止 ${t.due}（逾期 ${t.overdueDays} 天）`);
    }
    if (overdue.length > 15) lines.push(`- …另有 ${overdue.length - 15} 项逾期任务`);
  }

  lines.push("");
  lines.push(`由任务助手生成 · ${fmtTime(ctx.now)}`);
  return lines.join("\n");
}

export function renderOwnerDigest(owner: string, tasks: TaskItem[], ctx: RenderContext, maxItems = 20): string {
  const open = tasks.filter((t) => !t.completed && !t.cancelled);
  const overdueCount = open.filter((t) => t.overdueDays > 0).length;
  const head = overdueCount > 0
    ? `${owner}，你有 ${open.length} 项未完成（${overdueCount} 项已逾期）：`
    : `${owner}，你有 ${open.length} 项未完成：`;
  const lines: string[] = [head, ""];
  const shown = open.slice(0, maxItems);
  shown.forEach((t, i) => {
    const flag = t.overdueDays > 0 ? "[逾期] " : "";
    lines.push(`${i + 1}. ${flag}${truncate(t.text, 60)}${dueLabel(t, ctx.now)}${priorityLabel(t)}`);
  });
  if (open.length > shown.length) lines.push(`…还有 ${open.length - shown.length} 项，请到 Obsidian 查看`);
  lines.push("");
  lines.push(`—— 任务助手 · ${fmtTime(ctx.now)}`);
  return lines.join("\n");
}

export function renderOverdueDigest(owner: string, tasks: TaskItem[], ctx: RenderContext, maxItems = 20): string {
  const open = tasks.filter((t) => !t.completed && !t.cancelled && t.overdueDays > 0);
  const lines: string[] = [`${owner}，你有 ${open.length} 项逾期任务：`, ""];
  open.slice(0, maxItems).forEach((t, i) => {
    lines.push(`${i + 1}. ${truncate(t.text, 60)} 截止 ${t.due}（逾期 ${t.overdueDays} 天）`);
  });
  if (open.length > maxItems) lines.push(`…还有 ${open.length - maxItems} 项`);
  lines.push("");
  lines.push(`—— 任务助手 · ${fmtTime(ctx.now)}`);
  return lines.join("\n");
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
