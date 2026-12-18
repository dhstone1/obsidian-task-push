import type { TaskItem, Priority, OwnerSource } from "./types";
import { dayDiff, normalizeName, parseISODate, todayISO } from "./util";

const TASK_RE = /^(\s*)([-*+])\s+\[(.)\]\s?(.*)$/;
const DUE_RE = /(?:📅|📆)\s*(\d{4}-\d{2}-\d{2})/u;
const SCHED_RE = /⏳\s*(\d{4}-\d{2}-\d{2})/u;
const START_RE = /🛫\s*(\d{4}-\d{2}-\d{2})/u;
const DONE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/u;
const OWNER_TAG_RE = /#owner\/([^\s#\]]+)/iu;
const OWNER_FIELD_RE = /\[owner::\s*([^\]]+?)\s*\]/iu;
const OWNER_EMOJI_RE = /👤\s*([^\s#\]]+)/u;
const SUFFIX_OWNER_RE = /(?:^|\s)(?:@|👤|负责人[:：]|责任人[:：]|owner[:：])\s*([^\s#@,，。]+)\s*$/iu;
const TRAILING_TAG_RE = /(?:^|\s)#([^\s#]+)\s*$/u;
const TAG_RE = /(^|\s)(#[^\s#]+)/gu;

export interface FileParseResult {
  tasks: TaskItem[];
  frontmatterTags: string[];
  frontmatterOwner?: string;
  hasFrontmatter: boolean;
}

function stripFrontmatter(text: string): { fm: string; body: string; offset: number } {
  if (!text.startsWith("---")) return { fm: "", body: text, offset: 0 };
  const end = text.indexOf("\n---", 3);
  if (end === -1) return { fm: "", body: text, offset: 0 };
  const fm = text.slice(3, end);
  const bodyStart = text.indexOf("\n", end + 4);
  const offset = bodyStart === -1 ? text.length : bodyStart + 1;
  return { fm, body: text.slice(offset), offset };
}

function parseFrontmatter(fm: string): { tags: string[]; owner?: string } {
  const tags: string[] = [];
  let owner: string | undefined;
  const lines = fm.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = /^\s*([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!m) {
      const item = /^\s*-\s+(.+)$/.exec(line);
      if (item) tags.push(item[1].trim().replace(/^["\x27]|["\x27]$/g, ""));
      continue;
    }
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "tags" || key === "tag") {
      const inline = val.replace(/^\[|\]$/g, "");
      inline.split(/[,，]/).forEach((t) => {
        const v = t.trim().replace(/^["\x27]|["\x27]$/g, "");
        if (v) tags.push(v.startsWith("#") ? v : "#" + v);
      });
    } else if (key === "owner" || key === "负责人" || key === "assignee") {
      owner = val.replace(/^["\x27]|["\x27]$/g, "");
    }
  }
  return { tags, owner };
}

function priorityOf(s: string): Priority {
  if (s.includes("🔺")) return "highest";
  if (s.includes("⏫")) return "high";
  if (s.includes("🔼")) return "medium";
  if (s.includes("🔽")) return "low";
  if (s.includes("⏬")) return "lowest";
  return "none";
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  highest: "最高",
  high: "高",
  medium: "中",
  low: "低",
  lowest: "最低",
  none: "",
};

function cleanText(s: string): string {
  return s
    .replace(/(?:📅|📆)\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/⏳\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/🛫\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/✅\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/\[owner::[^\]]*\]/giu, "")
    .replace(/👤\s*[^\s#\]]+/gu, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/#owner\/[^\s#\]]+/giu, "")
    .replace(/(^|\s)#[^\s#]+/gu, " ")
    .replace(/[🔺⏫🔼🔽⏬🔁]/gu, "")
    .replace(/[📅📆⏳🛫✅]/gu, "")
    .replace(/@\{[^}]*\}/g, "")
    .replace(/[\s\-–—_·:：]+$/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ParseOptions {
  suffixOwner?: boolean;
  rosterNames?: string[];
}

export function parseFile(path: string, content: string, now: Date = new Date(), opts: ParseOptions = {}): FileParseResult {
  const { fm, body, offset } = stripFrontmatter(content);
  const front = parseFrontmatter(fm);
  const tasks: TaskItem[] = [];
  const lines = body.split(/\r?\n/);
  let inFence = false;
  let fenceMark = "";
  let inComment = false;
  let heading: string | undefined;
  let headingLevel: number | undefined;
  const baseLine = content.slice(0, offset).split("\n").length - 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)/.exec(line);
    if (fence) {
      if (!inFence) { inFence = true; fenceMark = fence[1]; }
      else if (fence[1] === fenceMark) { inFence = false; }
      continue;
    }
    if (inFence) continue;
    const comments = line.match(/%%/g);
    if (comments) {
      if (comments.length % 2 === 1) inComment = !inComment;
      if (inComment || comments.length > 0) continue;
    }
    if (inComment) continue;

    const hm = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (hm) {
      heading = hm[2].trim();
      headingLevel = hm[1].length;
      continue;
    }

    const m = TASK_RE.exec(line);
    if (!m) continue;
    const status = m[3];
    const rest = m[4] || "";
    const completed = status === "x" || status === "X";
    const cancelled = status === "-";

    const owners: { name: string; src: OwnerSource }[] = [];
    let cleaned = cleanText(rest);
    let suffixName: string | undefined;
    let suffixTag: string | undefined;
    if (opts.suffixOwner !== false) {
      const sm = SUFFIX_OWNER_RE.exec(cleaned);
      const rosterAll = (opts.rosterNames || []).map(normalizeName);
      const explicitMarker = /(?:负责人|责任人|owner)[:：]|👤/iu.test(sm ? sm[0] : "");
      const dateLike = sm ? /[{}]/.test(sm[1]) || /^\d/.test(sm[1].trim()) : false;
      const inRoster = sm ? rosterAll.includes(normalizeName(sm[1])) : false;
      if (sm && !dateLike && (explicitMarker || inRoster)) {
        suffixName = sm[1].trim();
        cleaned = cleaned.slice(0, sm.index).trim();
      } else if (opts.rosterNames && opts.rosterNames.length) {
        const roster = opts.rosterNames.map(normalizeName);
        const tm2 = TRAILING_TAG_RE.exec(rest.trim());
        if (tm2 && roster.includes(normalizeName(tm2[1]))) {
          suffixName = tm2[1].trim();
          suffixTag = "#" + tm2[1].trim();
        } else {
          const paren = /[（(]\s*([^（）()]{1,20})\s*[）)]\s*$/.exec(cleaned);
          const dash = /[-_—–]\s*([^\s\-_—–]{1,20})\s*$/.exec(cleaned);
          const cand = paren || dash;
          if (cand && roster.includes(normalizeName(cand[1]))) {
            suffixName = cand[1].trim();
            cleaned = cleaned.slice(0, cand.index).trim();
          } else {
            const lead = /^([^\s\-_—–]{1,20})\s*[-_—–]\s*/.exec(cleaned);
            if (lead && roster.includes(normalizeName(lead[1]))) {
              suffixName = lead[1].trim();
              cleaned = cleaned.slice(lead[0].length).trim();
            }
          }
        }
      }
    }
    let mm = OWNER_TAG_RE.exec(rest);
    if (suffixName) {
      const esc = suffixName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      cleaned = cleaned.replace(new RegExp("^" + esc + "\\s*[-_—–]\\s*"), "").trim();
    }
    if (mm) owners.push({ name: mm[1].trim(), src: "tag" });
    mm = OWNER_FIELD_RE.exec(rest);
    if (mm) owners.push({ name: mm[1].trim(), src: "field" });
    mm = OWNER_EMOJI_RE.exec(rest);
    if (mm) owners.push({ name: mm[1].trim(), src: "emoji" });
    if (owners.length === 0 && suffixName) owners.push({ name: suffixName, src: "suffix" });
    if (owners.length === 0 && front.owner) owners.push({ name: front.owner, src: "frontmatter" });

    const seen = new Set<string>();
    const uniq: { name: string; src: OwnerSource }[] = [];
    for (const o of owners) {
      const k = normalizeName(o.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      uniq.push(o);
    }

    const tags: string[] = [];
    let tm: RegExpExecArray | null;
    TAG_RE.lastIndex = 0;
    while ((tm = TAG_RE.exec(rest)) !== null) {
      const t = tm[2];
      if (/^#owner\//i.test(t)) continue;
      if (suffixTag && t.toLowerCase() === suffixTag.toLowerCase()) continue;
      tags.push(t);
    }

    const due = DUE_RE.exec(rest)?.[1];
    const scheduled = SCHED_RE.exec(rest)?.[1];
    const start = START_RE.exec(rest)?.[1];
    const braceDate = /@\{(\d{4}-\d{2}-\d{2})\}/.exec(rest)?.[1];
    const effDate = due || scheduled || start || braceDate;
    const effDateObj = effDate ? parseISODate(effDate) : null;
    const overdueDays = !completed && !cancelled && effDateObj ? Math.max(0, dayDiff(now, effDateObj)) : 0;

    tasks.push({
      file: path,
      line: baseLine + i + 1,
      raw: line,
      text: cleaned,
      ownerSuffix: suffixName,
      textSuffixTrimmed: cleaned,
      completed,
      cancelled,
      due,
      scheduled,
      start,
      effDate,
      heading,
      headingLevel,
      doneAt: DONE_RE.exec(rest)?.[1],
      priority: priorityOf(rest),
      tags,
      owner: uniq[0]?.name,
      ownerSource: uniq[0]?.src,
      ownerConflicts: uniq.slice(1).map((o) => o.name),
      overdueDays,
    });
  }

  return { tasks, frontmatterTags: front.tags, frontmatterOwner: front.owner, hasFrontmatter: fm.length > 0 };
}

export function sortTasks(tasks: TaskItem[]): TaskItem[] {
  const rank = (t: TaskItem) => (t.overdueDays > 0 ? 0 : t.due === todayISO() ? 1 : t.due ? 2 : 3);
  const prio: Record<Priority, number> = { highest: 0, high: 1, medium: 2, low: 3, lowest: 4, none: 5 };
  return [...tasks].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
    const p = prio[a.priority] - prio[b.priority];
    if (p !== 0) return p;
    return a.text.localeCompare(b.text, "zh-CN");
  });
}
