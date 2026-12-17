import type { Plan } from "./types";
import { parseHHMM } from "./util";

function allowedDay(plan: Plan, d: Date): boolean {
  if (plan.schedule.mode === "cron") return true;
  if (plan.schedule.skipWeekend) {
    const wd = d.getDay();
    if (wd === 0 || wd === 6) return false;
  }
  if (plan.schedule.mode === "weekly") {
    const days = plan.schedule.days || [];
    if (days.length === 0) return true;
    const wd = d.getDay() === 0 ? 7 : d.getDay();
    return days.includes(wd);
  }
  return true;
}

function fieldMatch(field: string, value: number, min: number, max: number): boolean {
  for (const part of field.split(",")) {
    const p = part.trim();
    if (!p) continue;
    const stepMatch = /^(.+)\/(\d+)$/.exec(p);
    const stepBody = stepMatch ? stepMatch[1] : p;
    const step = stepMatch ? Number(stepMatch[2]) : 1;
    let lo = min;
    let hi = max;
    if (stepBody !== "*") {
      const range = /^(\d+)-(\d+)$/.exec(stepBody);
      if (range) { lo = Number(range[1]); hi = Number(range[2]); }
      else { lo = Number(stepBody); hi = stepBody.includes("/") ? max : lo; }
      if (isNaN(lo)) continue;
      if (!stepMatch) hi = lo;
    }
    if (value >= lo && value <= hi && (value - lo) % step === 0) return true;
  }
  return false;
}

export function cronMatch(expr: string, d: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length < 5) return false;
  const [mi, ho, dom, mon, dow] = parts;
  if (!fieldMatch(mi, d.getMinutes(), 0, 59)) return false;
  if (!fieldMatch(ho, d.getHours(), 0, 23)) return false;
  if (!fieldMatch(dom, d.getDate(), 1, 31)) return false;
  if (!fieldMatch(mon, d.getMonth() + 1, 1, 12)) return false;
  const wd = d.getDay();
  const dowFields = dow.split(",");
  const dowMatch = dowFields.some((f) => fieldMatch(f === "7" ? "0" : f, wd, 0, 6));
  if (!dowMatch && dow !== "*") return false;
  return true;
}

function atTime(base: Date, h: number, m: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0, 0);
}

export function lastScheduledAt(plan: Plan, now: Date): Date | null {
  if (!plan.enabled) return null;
  if (plan.schedule.mode === "cron") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0, 0);
    for (let i = 0; i < 60 * 24 * 10; i++) {
      const d = new Date(start.getTime() - i * 60000);
      if (cronMatch(plan.schedule.cron || "", d)) return d;
    }
    return null;
  }
  const hm = parseHHMM(plan.schedule.time);
  if (!hm) return null;
  for (let i = 0; i < 10; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const cand = atTime(d, hm.h, hm.m);
    if (cand.getTime() > now.getTime()) continue;
    if (!allowedDay(plan, cand)) continue;
    return cand;
  }
  return null;
}

export function nextScheduledAt(plan: Plan, now: Date): Date | null {
  if (!plan.enabled) return null;
  if (plan.schedule.mode === "cron") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0, 0);
    for (let i = 1; i < 60 * 24 * 10; i++) {
      const d = new Date(start.getTime() + i * 60000);
      if (cronMatch(plan.schedule.cron || "", d)) return d;
    }
    return null;
  }
  const hm = parseHHMM(plan.schedule.time);
  if (!hm) return null;
  for (let i = 0; i < 10; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const cand = atTime(d, hm.h, hm.m);
    if (cand.getTime() <= now.getTime()) continue;
    if (!allowedDay(plan, cand)) continue;
    return cand;
  }
  return null;
}

export function describeSchedule(plan: Plan): string {
  if (plan.schedule.mode === "cron") return `cron: ${plan.schedule.cron}`;
  const hm = parseHHMM(plan.schedule.time);
  const t = hm ? `${String(hm.h).padStart(2, "0")}:${String(hm.m).padStart(2, "0")}` : "??:??";
  if (plan.schedule.mode === "daily") {
    return plan.schedule.skipWeekend ? `工作日 ${t}` : `每天 ${t}`;
  }
  const names = ["日", "一", "二", "三", "四", "五", "六"];
  const days = (plan.schedule.days || []).map((d) => names[d % 7]).join("、");
  return `每周${days} ${t}`;
}
