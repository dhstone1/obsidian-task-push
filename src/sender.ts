import { App } from "obsidian";
import type { Channel, Owner, Plan, SendLogEntry, TaskPushSettings, TaskItem } from "./types";
import { scanVault } from "./scanner";
import { groupByOwner, renderOwnerDigest, renderOverdueDigest, renderStatusList, renderSummary, findOwner } from "./render";
import { resolveUserIdByMobile, sendAppMarkdown, sendGroupMarkdown } from "./dingtalk";
import { dwsSendMarkdown } from "./dws";
import { normalizeName, parseHHMM, sleep } from "./util";

export interface MessageOutcome {
  channel: string;
  target: string;
  ok: boolean;
  code?: string;
  message?: string;
}

export interface RunReport {
  planName: string;
  scannedFiles: number;
  taskCount: number;
  messages: MessageOutcome[];
  skipped?: string;
  previews: { target: string; text: string }[];
}

export interface RunOptions {
  dryRun?: boolean;
  manual?: boolean;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function inQuietHours(settings: TaskPushSettings, now: Date): boolean {
  const q = settings.quietHours;
  if (!q || !q.enabled) return false;
  const s = parseHHMM(q.start);
  const e = parseHHMM(q.end);
  if (!s || !e) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const sv = s.h * 60 + s.m;
  const ev = e.h * 60 + e.m;
  if (sv === ev) return false;
  return sv < ev ? cur >= sv && cur < ev : cur >= sv || cur < ev;
}

function pickChannels(settings: TaskPushSettings, plan: Plan, type: "group" | "app" | "self"): Channel[] {
  const all = settings.channels.filter((c) => c.enabled);
  const scoped = plan.channelIds && plan.channelIds.length ? all.filter((c) => plan.channelIds.includes(c.id)) : all;
  return scoped.filter((c) => c.type === type);
}

function log(settings: TaskPushSettings, entry: SendLogEntry): void {
  settings.logs.unshift(entry);
  if (settings.logs.length > 500) settings.logs.length = 500;
}

function managerOwner(settings: TaskPushSettings): Owner | undefined {
  return settings.owners.find((o) => o.name.trim() === "*");
}

function filterTasks(plan: Plan, tasks: TaskItem[]): TaskItem[] {
  const active = tasks.filter((t) => !t.cancelled);
  if (plan.type === "summary") return active;
  if (plan.type === "status") return active.filter((t) => !t.completed);
  const open = active.filter((t) => !t.completed);
  if (plan.type === "overdue") return open.filter((t) => t.overdueDays > 0);
  return open;
}

export async function runPlan(app: App, settings: TaskPushSettings, plan: Plan, opts: RunOptions = {}): Promise<RunReport> {
  const now = new Date();
  const report: RunReport = { planName: plan.name, scannedFiles: 0, taskCount: 0, messages: [], previews: [] };

  const scan = await scanVault(
    app,
    plan.scope,
    settings.ownerRules,
    settings.suffixOwner !== false,
    settings.owners.map((o) => o.name)
  );
  report.scannedFiles = scan.scannedFiles;

  const rosterNames = new Set(settings.owners.map((o) => normalizeName(o.name)));
  const unknown = new Set<string>();
  if (rosterNames.size > 0) {
    for (const t of scan.tasks) {
      if (t.owner && !rosterNames.has(normalizeName(t.owner))) {
        unknown.add(t.owner);
        t.owner = undefined;
        t.ownerSource = undefined;
      }
    }
  }
  if (unknown.size > 0) {
    log(settings, {
      at: Date.now(),
      plan: plan.name,
      channel: "-",
      target: "-",
      ok: false,
      message: "名册中找不到负责人：" + [...unknown].join("、") + "（已按未分配处理）",
    });
  }
  const tasks = filterTasks(plan, scan.tasks).filter((t) => t.text.trim() !== "");
  report.taskCount = tasks.length;

  if (!opts.manual && inQuietHours(settings, now)) {
    report.skipped = "处于静默时段";
    return report;
  }

  const ctx = { now, vaultName: app.vault.getName() };
  const groupChannels = pickChannels(settings, plan, "group");
  const appChannels = pickChannels(settings, plan, "app");
  const selfChannels = pickChannels(settings, plan, "self");
  const allowDm = settings.mode === "B" && (appChannels.length > 0 || selfChannels.length > 0);

  if (groupChannels.length === 0 && appChannels.length === 0 && selfChannels.length === 0) {
    report.skipped = "没有可用通道：计划绑定的通道已停用或未勾选，请到设置里检查";
    log(settings, {
      at: Date.now(),
      plan: plan.name,
      channel: "-",
      target: "-",
      ok: false,
      message: "没有可用通道，未发送",
    });
    return report;
  }

  const deliver = async (channel: Channel, target: string, title: string, text: string, at: { mobiles?: string[]; userIds?: string[] } = {}) => {
    if (opts.dryRun) {
      report.previews.push({ target: `${channel.name} → ${target}`, text });
      return;
    }
    const res = channel.type === "group"
      ? await sendGroupMarkdown(channel, title, text, at)
      : channel.type === "self"
        ? await dwsSendMarkdown((at.userIds || [])[0] || "", text, channel.aiTag === true)
        : await sendAppMarkdown(channel, at.userIds || [], title, text);
    report.messages.push({ channel: channel.name, target, ok: res.ok, code: res.code, message: res.message });
    log(settings, { at: Date.now(), plan: plan.name, channel: channel.name, target, ok: res.ok, code: res.code, message: res.message });
    const gap = Math.max(0, settings.sendIntervalMs || 0);
    if (gap > 0) await sleep(gap);
  };

  // ---------- 汇总 ----------
  if (plan.type === "summary") {
    const text = renderSummary(
      tasks,
      ctx,
      plan.name,
      plan.template || settings.templates.summary,
      settings.templates.footer
    );
    const wantsGroup = plan.delivery !== "dm";
    const wantsDm = plan.delivery !== "group";

    if (wantsGroup && groupChannels.length) {
      for (const ch of groupChannels) await deliver(ch, "群", plan.name, text);
    }
    if (wantsDm && allowDm) {
      const mgr = managerOwner(settings);
      if (mgr && mgr.userId) {
        for (const ch of appChannels) await deliver(ch, mgr.name, plan.name, text, { userIds: [mgr.userId] });
        for (const ch of selfChannels) await deliver(ch, mgr.name, plan.name, text, { userIds: [mgr.userId] });
      } else if (!wantsGroup && groupChannels.length) {
        for (const ch of groupChannels) await deliver(ch, "群（未配置管理者，已降级）", plan.name, text);
      }
    } else if (wantsDm && !allowDm && !wantsGroup) {
      for (const ch of groupChannels) await deliver(ch, "群（未配置企业应用，已降级）", plan.name, text);
    }
    if (report.messages.length === 0 && report.previews.length === 0) {
      report.skipped = "没有可用通道";
    }
    return report;
  }

  // ---------- 状态清单（按文件/标题分组，标注状态与责任人） ----------
  if (plan.type === "status") {
    const listed = plan.unassigned === "ignore" ? tasks.filter((t) => t.owner) : tasks;
    const rendered = renderStatusList(listed, ctx, plan.name, {
      mentionStyle: settings.atStyle || "name",
      owners: settings.owners,
      template: plan.template || settings.templates.status,
    });
    if (rendered.count === 0) {
      report.skipped = "没有符合条件的任务";
      return report;
    }
    const mobiles = rendered.mentioned.length ? rendered.mentioned : undefined;
    for (const ch of groupChannels) {
      await deliver(ch, "群", plan.name, rendered.text, { mobiles });
    }
    if (plan.delivery !== "group" && allowDm) {
      const mgr = managerOwner(settings);
      if (mgr && mgr.userId) {
        for (const ch of appChannels) await deliver(ch, mgr.name, plan.name, rendered.text, { userIds: [mgr.userId] });
        for (const ch of selfChannels) await deliver(ch, mgr.name, plan.name, rendered.text, { userIds: [mgr.userId] });
      }
    }
    return report;
  }

  // ---------- 按人分派 / 逾期 ----------
  await autofillUserIds(app, settings, tasks, appChannels, report);
  const grouped = groupByOwner(tasks);
  const unassignedName = "__unassigned__";
  const unassignedTasks = grouped.get(unassignedName) || [];
  grouped.delete(unassignedName);

  // 未分配任务默认不发送；只有显式选择「发给兜底人」才投递
  const fallback = managerOwner(settings);
  if (unassignedTasks.length && plan.unassigned === "fallback" && fallback) {
    grouped.set(fallback.name, unassignedTasks);
  }

  const dedupeMs = Math.max(0, settings.dedupeHours || 0) * 3600 * 1000;
  const dedupeKeyBase = (name: string, list: TaskItem[]) =>
    hash(plan.id + "|" + normalizeName(name) + "|" + list.map((t) => t.file + ":" + t.line).sort().join(","));

  let sentCount = 0;
  for (const [name, list] of grouped) {
    if (list.length === 0 && !plan.sendWhenEmpty) continue;

    const owner = findOwner(settings.owners, name);
    if (owner && !owner.enabled) continue;

    const tplBody = plan.template || (plan.type === "overdue" ? settings.templates.overdue : settings.templates.assign);
    const text = plan.type === "overdue"
      ? renderOverdueDigest(name, list, ctx, plan.maxItemsPerPerson, tplBody, settings.templates.footer)
      : renderOwnerDigest(name, list, ctx, plan.maxItemsPerPerson, tplBody, settings.templates.footer);

    const key = dedupeKeyBase(name, list);
    if (!opts.manual && dedupeMs > 0) {
      const prev = settings.fingerprints[key];
      if (prev && Date.now() - prev < dedupeMs) continue;
    }

    let delivered = false;
    const ownerUserId = owner?.userId;
    const dmCapable = allowDm && Boolean(ownerUserId) && (appChannels.length > 0 || selfChannels.length > 0);
    const dmWanted = plan.delivery !== "group" || groupChannels.length === 0;

    if (dmWanted && dmCapable && ownerUserId) {
      for (const ch of appChannels) {
        await deliver(ch, name, "任务提醒", text, { userIds: [ownerUserId] });
        delivered = true;
      }
      for (const ch of selfChannels) {
        await deliver(ch, name, "任务提醒", text, { userIds: [ownerUserId] });
        delivered = true;
      }
    }

    const needGroup = plan.delivery === "group" || !delivered;
    if (needGroup && groupChannels.length) {
      const mobile = owner && owner.mobile ? owner.mobile : "";
      const groupText = mobile ? `${text}\n\n@${mobile}` : text;
      for (const ch of groupChannels) {
        await deliver(ch, mobile ? `群@${name}` : `群（${name} 无手机号）`, "任务提醒", groupText, {
          mobiles: mobile ? [mobile] : undefined,
        });
        delivered = true;
      }
    }

    if (delivered && plan.delivery === "group" && groupChannels.length === 0) {
      log(settings, {
        at: Date.now(),
        plan: plan.name,
        channel: "-",
        target: name,
        ok: true,
        message: "计划投递方式为「群内 @」，但所选通道不支持群发，已改为私聊发送",
      });
    }

    if (delivered) {
      sentCount++;
      settings.fingerprints[key] = Date.now();
    } else if (!opts.dryRun) {
      const why = !owner
        ? "不在名册中"
        : !owner.userId && !groupChannels.length
          ? "缺少钉钉用户ID且无群通道"
          : plan.delivery === "group" && groupChannels.length === 0
            ? "通道不支持群发"
            : "无可用的接收方式";
      log(settings, { at: Date.now(), plan: plan.name, channel: "-", target: name, ok: false, message: "未发送：" + why });
    }
  }

  if (sentCount === 0 && report.messages.length === 0 && report.previews.length === 0) {
    if (tasks.length === 0) {
      report.skipped = "没有符合条件的任务";
    } else if (unassignedTasks.length === tasks.length) {
      report.skipped = "全部任务未分配负责人，未发送（可在名册或规则中配置归属）";
    } else if (plan.delivery === "group" && groupChannels.length === 0) {
      report.skipped = "投递方式为「群内 @」，但所选通道不含群机器人；个人账号/企业内部应用只能私聊。请改投递方式或勾选群通道";
    } else if (!allowDm && groupChannels.length === 0) {
      report.skipped = "没有可用的通道：请检查通道是否启用、计划是否勾选";
    } else {
      const missing = groupedNamesWithoutUser(settings, grouped);
      report.skipped = missing.length
        ? "私聊需要钉钉用户ID，以下负责人缺失：" + missing.join("、")
        : "全部被去重或静默跳过（去重时长 " + settings.dedupeHours + " 小时）";
    }
  }
  return report;
}

function groupedNamesWithoutUser(settings: TaskPushSettings, grouped: Map<string, TaskItem[]>): string[] {
  const out: string[] = [];
  for (const name of grouped.keys()) {
    const o = findOwner(settings.owners, name);
    if (!o || !o.userId) out.push(name);
  }
  return out;
}

async function autofillUserIds(
  app: App,
  settings: TaskPushSettings,
  tasks: TaskItem[],
  appChannels: Channel[],
  report: RunReport
): Promise<void> {
  const needed = new Set(tasks.map((t) => t.owner).filter((n): n is string => Boolean(n)));
  if (needed.size === 0) return;
  const ch = appChannels[0];
  if (!ch) return;

  for (const owner of settings.owners) {
    if (!needed.has(owner.name)) continue;
    if (owner.userId) continue;
    const mobile = (owner.mobile || "").trim();
    if (!mobile) continue;
    const res = await resolveUserIdByMobile(ch, mobile);
    if (res.ok && res.userId) {
      owner.userId = res.userId;
      log(settings, {
        at: Date.now(),
        plan: report.planName,
        channel: ch.name,
        target: owner.name,
        ok: true,
        message: "已用手机号 " + mobile + " 自动补全 userId",
      });
    } else {
      log(settings, {
        at: Date.now(),
        plan: report.planName,
        channel: ch.name,
        target: owner.name,
        ok: false,
        message: "手机号补全 userId 失败：" + (res.message || "未知原因"),
      });
    }
  }
  await Promise.resolve(app);
}

export function summarizeReport(r: RunReport): string {
  if (r.skipped) return `${r.planName}：${r.skipped}`;
  const ok = r.messages.filter((m) => m.ok).length;
  const fail = r.messages.length - ok;
  const dry = r.previews.length;
  const parts = [`${r.planName}：任务 ${r.taskCount} 条`];
  if (dry) parts.push(`预览 ${dry} 条`);
  if (r.messages.length) parts.push(`发送成功 ${ok}，失败 ${fail}`);
  return parts.join("｜");
}