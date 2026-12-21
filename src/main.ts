import { Notice, Plugin } from "obsidian";
import { mergeSettings } from "./defaults";
import { TaskPushSettingTab } from "./settingsTab";
import type { Plan, SendResult, TaskPushSettings } from "./types";
import { inQuietHours, runPlan, summarizeReport } from "./sender";
import type { RunReport } from "./sender";
import { describeSchedule, lastScheduledAt, nextScheduledAt } from "./schedule";
import { testChannel } from "./dingtalk";
import { dwsIdentity, dwsInstalled } from "./dws";
import { resolveUserIdByMobile } from "./dingtalk";
import { PreviewModal } from "./modals";
import { fmtDateTime } from "./util";

const TICK_MS = 30 * 1000;
const CATCHUP_WINDOW_MS = 12 * 3600 * 1000;

export default class TaskPushPlugin extends Plugin {
  settings: TaskPushSettings;
  private statusBar: HTMLElement | null = null;
  private timer: number | null = null;
  private running: Set<string> = new Set();

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new TaskPushSettingTab(this.app, this));
    this.statusBar = this.addStatusBarItem();
    this.statusBar.setText("任务助手：加载中");

    this.addRibbonIcon("send", "任务助手：立即发送待办提醒", () => { void this.runByType("assign"); });

    this.addCommand({ id: "preview-assign", name: "预览：未完成任务分组", callback: () => { void this.previewByType("assign"); } });
    this.addCommand({ id: "preview-summary", name: "预览：汇总报告", callback: () => { void this.previewByType("summary"); } });
    this.addCommand({ id: "send-assign", name: "立即发送：待办提醒", callback: () => { void this.runByType("assign"); } });
    this.addCommand({ id: "send-summary", name: "立即发送：汇总报告", callback: () => { void this.runByType("summary"); } });
    this.addCommand({ id: "test-channels", name: "测试全部通道", callback: () => { void this.testAllChannels(); } });
    this.addCommand({ id: "reload", name: "重新加载配置", callback: () => { void this.reloadConfig(); } });

    this.app.workspace.onLayoutReady(() => this.startScheduler());
  }

  onunload(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startScheduler(): void {
    this.refreshStatusBar();
    this.tick();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.registerInterval(this.timer);
  }

  private tick(): void {
    const now = new Date();
    for (const plan of this.settings.plans) {
      if (!plan.enabled) continue;
      if (this.running.has(plan.id)) continue;
      const due = lastScheduledAt(plan, now);
      if (!due) continue;
      const lastRun = plan.lastRunAt || 0;
      if (due.getTime() <= lastRun) continue;
      if (inQuietHours(this.settings, now)) continue;
      if (now.getTime() - due.getTime() > CATCHUP_WINDOW_MS) {
        plan.lastRunAt = due.getTime();
        this.settings.logs.unshift({ at: Date.now(), plan: plan.name, channel: "-", target: "-", ok: false, message: "错过时间超过 12 小时，未补发" });
        void this.saveSettings();
        continue;
      }
      void this.execute(plan, false);
    }
    this.refreshStatusBar();
  }

  private async execute(plan: Plan, manual: boolean): Promise<RunReport | null> {
    if (this.running.has(plan.id)) return null;
    this.running.add(plan.id);
    try {
      plan.lastRunAt = Date.now();
      const report = await runPlan(this.app, this.settings, plan, { manual });
      await this.saveSettings();
      if (manual) new Notice(this.reportText(report), 6000);
      return report;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.settings.logs.unshift({ at: Date.now(), plan: plan.name, channel: "-", target: "-", ok: false, message: msg });
      await this.saveSettings();
      new Notice("任务助手出错：" + msg, 8000);
      return null;
    } finally {
      this.running.delete(plan.id);
    }
  }

  reportText(report: RunReport): string {
    const base = summarizeReport(report);
    const fails = report.messages.filter((m) => !m.ok);
    if (fails.length === 0) return base;
    const first = fails[0];
    return base + "｜首个失败：" + first.channel + " → " + first.target + "：" + (first.message || first.code || "");
  }

  refreshStatusBar(): void {
    if (!this.statusBar) return;
    const now = new Date();
    let next: Date | null = null;
    let name = "";
    for (const plan of this.settings.plans) {
      if (!plan.enabled) continue;
      const t = nextScheduledAt(plan, now);
      if (t && (!next || t.getTime() < next.getTime())) {
        next = t;
        name = plan.name;
      }
    }
    this.statusBar.setText(next ? "任务助手 · 下次：" + fmtDateTime(next) + "（" + name + "）" : "任务助手 · 无启用计划");
  }

  async previewPlan(plan: Plan): Promise<RunReport> {
    return await runPlan(this.app, this.settings, plan, { dryRun: true, manual: true });
  }

  async runPlanNow(plan: Plan): Promise<RunReport> {
    const report = await this.execute(plan, true);
    if (report) return report;
    return { planName: plan.name, scannedFiles: 0, taskCount: 0, messages: [], previews: [], skipped: "该计划正在执行中" };
  }

  private async runByType(type: Plan["type"]): Promise<void> {
    const plans = this.settings.plans.filter((p) => p.type === type);
    if (plans.length === 0) {
      new Notice("没有类型为「" + type + "」的计划，请先在设置中创建");
      return;
    }
    new Notice("开始执行 " + plans.length + " 个计划…");
    for (const p of plans) {
      const r = await this.runPlanNow(p);
      new Notice(this.reportText(r), 6000);
    }
  }

  private async previewByType(type: Plan["type"]): Promise<void> {
    const plan = this.settings.plans.find((p) => p.type === type);
    if (!plan) {
      new Notice("没有可用的计划");
      return;
    }
    const report = await this.previewPlan(plan);
    const text = report.previews.length
      ? report.previews.map((x) => "【" + x.target + "】\n" + x.text).join("\n\n————\n\n")
      : "没有可预览内容。" + (report.skipped || "");
    new PreviewModal(this.app, "预览 · " + plan.name + "（" + report.taskCount + " 条任务）", text).open();
  }

  async dwsStatus(): Promise<string> {
    if (!dwsInstalled()) return "未检测到钉钉 CLI（dws），请先执行 npm install -g dingtalk-workspace-cli";
    const id = await dwsIdentity();
    if (!id.authenticated) return "钉钉 CLI 未登录，请在终端执行 dws auth login";
    return "已登录：" + (id.userName || id.userId) + "（" + (id.corpName || "-") + "）";
  }

  async autofillUserIds(): Promise<string> {
    const app = this.settings.channels.find((c) => c.type === "app" && c.enabled && c.clientId && c.clientSecret);
    const targets = this.settings.owners.filter((o) => !o.userId && (o.mobile || "").trim());
    if (targets.length === 0) return "没有需要补全的人员（都已填写 userId 或缺少手机号）";
    if (!app) return "需要先在「钉钉通道」启用一个企业内部应用通道（用于查手机号）";

    let ok = 0;
    const failed: string[] = [];
    for (const o of targets) {
      const res = await resolveUserIdByMobile(app, o.mobile || "");
      if (res.ok && res.userId) {
        o.userId = res.userId;
        ok++;
      } else {
        failed.push(o.name + "（" + (res.message || "失败") + "）");
      }
    }
    if (ok) await this.saveSettings();
    return "补全成功 " + ok + " 人" + (failed.length ? "；失败：" + failed.join("、") : "");
  }

  async testChannelById(id: string): Promise<SendResult> {
    const ch = this.settings.channels.find((c) => c.id === id);
    if (!ch) return { ok: false, message: "通道不存在" };
    const userIds = this.settings.owners.map((o) => o.userId || "").filter(Boolean);
    return await testChannel(ch, userIds);
  }

  private async testAllChannels(): Promise<void> {
    const list = this.settings.channels.filter((c) => c.enabled);
    if (list.length === 0) {
      new Notice("没有启用的通道");
      return;
    }
    for (const ch of list) {
      const userIds = this.settings.owners.map((o) => o.userId || "").filter(Boolean);
      const res: SendResult = await testChannel(ch, userIds);
      new Notice(ch.name + "：" + (res.ok ? "成功" : "失败 " + (res.message || res.code)), 5000);
    }
  }

  private async reloadConfig(): Promise<void> {
    await this.loadSettings();
    this.refreshStatusBar();
    new Notice("配置已重新加载");
  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as Partial<TaskPushSettings> | null;
    this.settings = mergeSettings(raw);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.refreshStatusBar();
  }

  planSummary(plan: Plan): string {
    return plan.name + " · " + describeSchedule(plan);
  }
}