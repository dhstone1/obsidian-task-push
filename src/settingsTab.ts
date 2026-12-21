import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type TaskPushPlugin from "./main";
import type { Plan } from "./types";
import { defaultChannel, defaultOwner, defaultPlan } from "./defaults";
import { ownersToCSV } from "./roster";
import { ImportRosterModal, PreviewModal } from "./modals";
import { describeSchedule } from "./schedule";
import { DEFAULT_TEMPLATES, PLACEHOLDERS } from "./templates";
import { splitList } from "./util";

export class TaskPushSettingTab extends PluginSettingTab {
  plugin: TaskPushPlugin;

  constructor(app: App, plugin: TaskPushPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const host = this.findScrollHost();
    const top = host ? host.scrollTop : 0;
    this.renderAll();
    const restore = () => {
      if (host) host.scrollTop = top;
      if (this.containerEl) this.containerEl.scrollTop = top;
    };
    restore();
    window.requestAnimationFrame(restore);
    window.setTimeout(restore, 60);
  }

  private renderAll(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("任务助手（钉钉）").setHeading();
    containerEl.createEl("p", { text: "定时汇总 Obsidian 任务，按负责人推送到钉钉群或私聊。", cls: "setting-item-description" });
    this.renderBasic();
    this.renderRoster();
    this.renderOwnerRules();
    this.renderTemplates();
    this.renderChannels();
    this.renderPlans();
    this.renderLogs();
  }

  private async save(): Promise<void> {
    await this.plugin.saveSettings();
  }

  private collapsed = new Map<string, boolean>();

  /** 可折叠分区：返回折叠体内的容器 */
  private section(host: HTMLElement, title: string, opts: { badge?: string; open?: boolean } = {}): HTMLElement {
    const key = title;
    if (!this.collapsed.has(key)) this.collapsed.set(key, !(opts.open === true));
    const details = host.createEl("details", { cls: "tpd-section" });
    details.open = !this.collapsed.get(key);
    const summary = details.createEl("summary", { cls: "tpd-summary" });
    summary.createSpan({ text: title, cls: "tpd-summary-title" });
    if (opts.badge) summary.createSpan({ text: opts.badge, cls: "tpd-badge" });
    details.addEventListener("toggle", () => this.collapsed.set(key, !details.open));
    return details.createDiv({ cls: "tpd-section-body" });
  }

  /** 找到设置页真正的滚动容器 */
  private findScrollHost(): HTMLElement | null {
    let el: HTMLElement | null = this.containerEl;
    for (let i = 0; i < 8 && el; i++) {
      const style = window.getComputedStyle(el);
      const scrollable = style.overflowY === "auto" || style.overflowY === "scroll";
      if (scrollable && el.scrollHeight > el.clientHeight) return el;
      el = el.parentElement;
    }
    return this.containerEl.parentElement;
  }

  /** 兼容旧调用：重建设置页（滚动位置由 display 保留） */
  private rerender(): void {
    this.display();
  }

  private renderBasic(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    sec = this.section(secHost, "基础设置", { open: true });

    new Setting(sec)
      .setName("能力模式")
      .setDesc("A：仅群机器人（无需管理员）。B：群机器人 + 企业内部应用（可私聊、可精确 @）。")
      .addDropdown((d) => {
        d.addOption("A", "A · 仅群机器人").addOption("B", "B · 群 + 企业内部应用");
        d.setValue(this.plugin.settings.mode).onChange(async (v) => {
          this.plugin.settings.mode = v as "A" | "B";
          await this.save();
        });
      });

    new Setting(sec)
      .setName("群内 @ 显示形式")
      .setDesc("姓名：正文写 @张三（好看，但可能不高亮）；手机号：正文写 @13800000000（钉钉必定高亮并通知）。")
      .addDropdown((d) => {
        d.addOption("name", "@姓名").addOption("mobile", "@手机号");
        d.setValue(this.plugin.settings.atStyle || "name").onChange(async (v) => {
          this.plugin.settings.atStyle = v as "name" | "mobile";
          await this.save();
        });
      });

    new Setting(sec)
      .setName("静默时段")
      .setDesc("该时段内定时任务不发送，顺延到结束后。手动触发不受限制。")
      .addToggle((t) => {
        t.setValue(this.plugin.settings.quietHours.enabled).onChange(async (v) => {
          this.plugin.settings.quietHours.enabled = v;
          await this.save();
        });
      })
      .addText((t) => {
        t.setPlaceholder("22:00").setValue(this.plugin.settings.quietHours.start).onChange(async (v) => {
          this.plugin.settings.quietHours.start = v.trim();
          await this.save();
        });
      })
      .addText((t) => {
        t.setPlaceholder("08:00").setValue(this.plugin.settings.quietHours.end).onChange(async (v) => {
          this.plugin.settings.quietHours.end = v.trim();
          await this.save();
        });
      });

    new Setting(sec)
      .setName("去重时长（小时）")
      .setDesc("同一计划、同一接收人、同样任务集合在该时长内不重复发送。0 表示关闭。")
      .addText((t) => {
        t.setValue(String(this.plugin.settings.dedupeHours)).onChange(async (v) => {
          const n = Number(v);
          if (!isNaN(n) && n >= 0) { this.plugin.settings.dedupeHours = n; await this.save(); }
        });
      });

    new Setting(sec)
      .setName("发送间隔（毫秒）")
      .setDesc("逐条发送之间的间隔，避免触发钉钉限流，建议 2000。")
      .addText((t) => {
        t.setValue(String(this.plugin.settings.sendIntervalMs)).onChange(async (v) => {
          const n = Number(v);
          if (!isNaN(n) && n >= 0) { this.plugin.settings.sendIntervalMs = n; await this.save(); }
        });
      });
  }

  private renderRoster(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "人员名册", { open: true, badge: this.plugin.settings.owners.length + " 人" });

    new Setting(sec)
      .setName("名册管理")
      .setDesc(`当前 ${s.owners.length} 人。姓名需与任务中 #owner/姓名 一致；姓名填 * 表示兜底/管理者接收人。`)
      .addButton((b) => {
        b.setButtonText("新增").onClick(async () => {
          s.owners.push(defaultOwner());
          await this.save();
          this.rerender();
        });
      })
      .addButton((b) => {
        b.setButtonText("批量导入").onClick(() => {
          new ImportRosterModal(this.app, s.owners, async (owners) => {
            s.owners = owners;
            await this.save();
            this.rerender();
          }).open();
        });
      })
      .addButton((b) => {
        b.setButtonText("补全 userId").onClick(async () => {
          b.setDisabled(true);
          const res = await this.plugin.autofillUserIds();
          b.setDisabled(false);
          new Notice(res);
          this.rerender();
        });
      })
      .addButton((b) => {
        b.setButtonText("导出 CSV").onClick(async () => {
          const path = "_taskpush/roster.csv";
          if (!(await this.app.vault.adapter.exists("_taskpush"))) await this.app.vault.adapter.mkdir("_taskpush");
          await this.app.vault.adapter.write(path, "\uFEFF" + ownersToCSV(s.owners));
          new Notice("已导出到 " + path);
        });
      });

    const table = sec.createDiv();
    table.createDiv({ text: "姓名 ｜ 手机号 ｜ 钉钉用户ID ｜ 部门 ｜ 启用", cls: "setting-item-description" });

    s.owners.forEach((o, idx) => {
      const row = table.createDiv({ cls: "tpd-row" });
      const mk = (value: string, ph: string, onChange: (v: string) => void) => {
        const input = row.createEl("input", { type: "text" });
        input.value = value;
        input.placeholder = ph;
        input.onchange = async () => { onChange(input.value.trim()); await this.save(); };
      };
      mk(o.name, "姓名", (v) => { o.name = v; });
      mk(o.mobile || "", "手机号", (v) => { o.mobile = v; });
      mk(o.userId || "", "userId", (v) => { o.userId = v; });
      mk(o.dept || "", "部门", (v) => { o.dept = v; });
      const toggle = row.createEl("input", { type: "checkbox" });
      toggle.checked = o.enabled;
      toggle.onchange = async () => { o.enabled = toggle.checked; await this.save(); };
      const del = row.createEl("button", { text: "删除" });
      del.onclick = async () => { s.owners.splice(idx, 1); await this.save(); this.rerender(); };
    });
  }

  private renderOwnerRules(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "负责人识别规则", { open: false, badge: this.plugin.settings.ownerRules.length + " 条" });
    sec.createEl("p", {
      text: "识别顺序：行内标记（#owner/姓名、[owner:: 姓名]、👤姓名）→ 行尾（@姓名、负责人：姓名）→ frontmatter owner → 文件标签规则 → 文件夹规则。命中即停止。",
      cls: "setting-item-description",
    });

    new Setting(sec)
      .setName("识别行尾负责人")
      .setDesc("任务末尾写 @刘斌 或 负责人：刘斌 时自动归属，且姓名需在名册中。")
      .addToggle((t) => {
        t.setValue(s.suffixOwner !== false).onChange(async (v) => {
          s.suffixOwner = v;
          await this.save();
        });
      });

    new Setting(sec)
      .setName("按文件夹 / 文件标签分人")
      .setDesc("同名冲突时，路径更长的文件夹规则优先；文件夹规则整体优先于标签规则。")
      .addButton((b) => {
        b.setButtonText("新增规则").onClick(async () => {
          s.ownerRules.push({ type: "folder", value: "", owner: "" });
          await this.save();
          this.rerender();
        });
      });

    s.ownerRules.forEach((rule, idx) => {
      const row = sec.createDiv({ cls: "tpd-row" });
      const typeSel = row.createEl("select");
      const optFolder = typeSel.createEl("option", { text: "文件夹", value: "folder" });
      const optTag = typeSel.createEl("option", { text: "文件标签", value: "tag" });
      typeSel.value = rule.type;
      optFolder.selected = rule.type === "folder";
      optTag.selected = rule.type === "tag";
      typeSel.onchange = async () => {
        rule.type = typeSel.value as "folder" | "tag";
        await this.save();
        this.rerender();
      };

      const mk = (value: string, ph: string, onChange: (v: string) => void) => {
        const input = row.createEl("input", { type: "text" });
        input.value = value;
        input.placeholder = ph;
        input.addClass("tpd-input");
        input.onchange = async () => { onChange(input.value.trim()); await this.save(); };
      };
      mk(rule.value, rule.type === "folder" ? "文件夹路径，如 工作/刘斌" : "标签，如 #刘斌", (v) => { rule.value = v; });
      mk(rule.owner, "负责人姓名", (v) => { rule.owner = v; });
      const del = row.createEl("button", { text: "删除" });
      del.onclick = async () => { s.ownerRules.splice(idx, 1); await this.save(); this.rerender(); };
    });
  }

  private renderTemplates(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "消息模板", { open: false, badge: "5 项" });
    sec.createEl("p", {
      text: "用 {{占位符}} 拼装正文。留空占位符会被替换成空字符串，多余空行自动合并。",
      cls: "setting-item-description",
    });

    const docs = sec.createDiv({ cls: "tpd-log" });
    for (const p of PLACEHOLDERS) {
      docs.createDiv({ text: p.key + "  " + p.desc + "  （" + p.where + "）" });
    }

    const items: [keyof typeof s.templates, string, string][] = [
      ["status", "状态清单模板", "按「标题（文件）」分组"],
      ["assign", "个人待办模板", "按人分派，一人一条"],
      ["overdue", "逾期提醒模板", "只发逾期任务"],
      ["summary", "汇总日报模板", "统计 + 按人汇总"],
      ["footer", "页脚模板", "{{footer}} 的内容"],
    ];

    for (const [key, label, desc] of items) {
      const setting = new Setting(sec).setName(label).setDesc(desc);
      setting.addButton((b) => {
        b.setButtonText("恢复默认").onClick(async () => {
          s.templates[key] = DEFAULT_TEMPLATES[key];
          await this.save();
          this.rerender();
        });
      });
      const area = sec.createEl("textarea", { cls: "tpd-preview" });
      area.rows = key === "footer" ? 2 : 8;
      area.addClass("tpd-full");
      area.value = s.templates[key];
      area.onchange = async () => {
        s.templates[key] = area.value;
        await this.save();
      };
    }
  }

  private renderChannels(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "钉钉通道", { open: false, badge: this.plugin.settings.channels.length + " 个" });
    new Setting(sec)
      .setDesc("群机器人：Webhook + 可选加签。企业内部应用：Client ID / Secret / robotCode。个人账号：用本机登录的钉钉 CLI 以你本人身份发送。")
      .addButton((b) => {
        b.setButtonText("新增通道").onClick(async () => {
          s.channels.push(defaultChannel());
          await this.save();
          this.rerender();
        });
      });

    s.channels.forEach((ch, idx) => {
      const box = sec.createDiv();
      box.addClass("tpd-box");
      const head = new Setting(box).setName("通道 " + (idx + 1));
      head.addText((t) => {
        t.setPlaceholder("名称").setValue(ch.name).onChange(async (v) => { ch.name = v; await this.save(); });
      });
      head.addDropdown((d) => {
        d.addOption("group", "群机器人").addOption("app", "企业内部应用").addOption("self", "个人账号（钉钉 CLI）");
        d.setValue(ch.type).onChange(async (v) => {
          ch.type = v as "group" | "app" | "self";
          await this.save();
          this.rerender();
        });
      });
      head.addToggle((t) => {
        t.setValue(ch.enabled).onChange(async (v) => { ch.enabled = v; await this.save(); });
      });
      head.addButton((b) => {
        b.setButtonText("测试发送").onClick(async () => {
          b.setDisabled(true);
          const res = await this.plugin.testChannelById(ch.id);
          b.setDisabled(false);
          new Notice(res.ok ? "测试成功" : "测试失败：" + (res.message || res.code), 6000);
        });
      });
      head.addButton((b) => {
        b.setButtonText("删除").onClick(async () => { s.channels.splice(idx, 1); await this.save(); this.rerender(); });
      });

      if (ch.type === "self") {
        new Setting(box)
          .setName("AI 角标")
          .setDesc("开启后消息带「AI 发送」标记；关闭则看起来与手动发送一致。")
          .addToggle((t) => {
            t.setValue(ch.aiTag === true).onChange(async (v) => { ch.aiTag = v; await this.save(); });
          });
        const hint = box.createDiv({ cls: "setting-item-description" });
        hint.setText("使用本机已登录的钉钉账号发送，收件人取「人员名册」里的钉钉用户ID。需先安装并登录钉钉 CLI。");
        new Setting(box)
          .addButton((b) => {
            b.setButtonText("检查 CLI 状态").onClick(async () => {
              const st2 = await this.plugin.dwsStatus();
              new Notice(st2);
            });
          });
      }
      if (ch.type === "group") {
        new Setting(box).setName("Webhook").addText((t) => {
          t.setPlaceholder("https://oapi.dingtalk.com/robot/send?access_token=...")
            .setValue(ch.webhook || "")
            .onChange(async (v) => { ch.webhook = v.trim(); await this.save(); });
        });
        new Setting(box).setName("加签密钥").setDesc("SEC 开头；未开启加签则留空").addText((t) => {
          t.inputEl.type = "password";
          t.setPlaceholder("SEC...").setValue(ch.secret || "").onChange(async (v) => { ch.secret = v.trim(); await this.save(); });
        });
        new Setting(box).setName("自定义关键词").setDesc("安全设置选关键词时填写，插件会自动确保正文包含").addText((t) => {
          t.setPlaceholder("可选").setValue(ch.keyword || "").onChange(async (v) => { ch.keyword = v.trim(); await this.save(); });
        });
      } else {
        new Setting(box).setName("Client ID").addText((t) => {
          t.setValue(ch.clientId || "").onChange(async (v) => { ch.clientId = v.trim(); await this.save(); });
        });
        new Setting(box).setName("Client Secret").addText((t) => {
          t.inputEl.type = "password";
          t.setValue(ch.clientSecret || "").onChange(async (v) => { ch.clientSecret = v.trim(); await this.save(); });
        });
        new Setting(box).setName("robotCode").addText((t) => {
          t.setValue(ch.robotCode || "").onChange(async (v) => { ch.robotCode = v.trim(); await this.save(); });
        });
      }
    });
  }

  private renderPlans(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "推送计划", { open: true, badge: this.plugin.settings.plans.length + " 个" });
    new Setting(sec)
      .setDesc("汇总：发统计；分派：按负责人发未完成；逾期：只发逾期。")
      .addButton((b) => {
        b.setButtonText("新增计划").onClick(async () => {
          s.plans.push(defaultPlan("新计划", "assign", "09:30"));
          await this.save();
          this.rerender();
        });
      });

    s.plans.forEach((p, idx) => {
      const box = sec.createDiv();
      box.addClass("tpd-box");

      const head = new Setting(box).setName("计划 " + (idx + 1));
      head.addText((t) => {
        t.setPlaceholder("名称").setValue(p.name).onChange(async (v) => { p.name = v; await this.save(); });
      });
      head.addDropdown((d) => {
        d.addOption("summary", "汇总")
          .addOption("assign", "未完成分派（每人一条）")
          .addOption("status", "状态清单（按文件分组）")
          .addOption("overdue", "逾期提醒");
        d.setValue(p.type).onChange(async (v) => { p.type = v as Plan["type"]; await this.save(); });
      });
      head.addToggle((t) => {
        t.setValue(p.enabled).onChange(async (v) => { p.enabled = v; await this.save(); this.plugin.refreshStatusBar(); });
      });

      const timeRow = new Setting(box).setName("时间").setDesc(describeSchedule(p));
      timeRow.addDropdown((d) => {
        d.addOption("daily", "每天").addOption("weekly", "每周").addOption("cron", "cron");
        d.setValue(p.schedule.mode).onChange(async (v) => {
          p.schedule.mode = v as Plan["schedule"]["mode"];
          await this.save();
          this.rerender();
        });
      });
      timeRow.addText((t) => {
        t.setPlaceholder("09:30").setValue(p.schedule.time).onChange(async (v) => { p.schedule.time = v.trim(); await this.save(); });
      });

      if (p.schedule.mode === "weekly") {
        new Setting(box).setName("星期").setDesc("1=周一 … 7=周日，逗号分隔").addText((t) => {
          t.setValue((p.schedule.days || []).join(",")).onChange(async (v) => {
            p.schedule.days = splitList(v).map(Number).filter((n) => n >= 1 && n <= 7);
            await this.save();
          });
        });
      }
      if (p.schedule.mode === "cron") {
        new Setting(box).setName("cron 表达式").setDesc("5 段：分 时 日 月 周，例如 30 18 * * 1-5").addText((t) => {
          t.setValue(p.schedule.cron || "").onChange(async (v) => { p.schedule.cron = v.trim(); await this.save(); });
        });
      } else {
        new Setting(box).setName("跳过周末").addToggle((t) => {
          t.setValue(p.schedule.skipWeekend).onChange(async (v) => { p.schedule.skipWeekend = v; await this.save(); });
        });
      }

      new Setting(box).setName("任务范围").addDropdown((d) => {
        d.addOption("vault", "整个库").addOption("folder", "指定文件夹").addOption("tag", "指定标签");
        d.setValue(p.scope.mode).onChange(async (v) => {
          p.scope.mode = v as Plan["scope"]["mode"];
          await this.save();
          this.rerender();
        });
      });

      if (p.scope.mode === "folder") {
        new Setting(box).setName("文件夹").setDesc("逗号分隔").addText((t) => {
          t.setPlaceholder("Work, 项目").setValue((p.scope.folders || []).join(",")).onChange(async (v) => {
            p.scope.folders = splitList(v);
            await this.save();
          });
        });
      }
      if (p.scope.mode === "tag") {
        new Setting(box).setName("标签").setDesc("逗号分隔").addText((t) => {
          t.setPlaceholder("#work, #项目").setValue((p.scope.tags || []).join(",")).onChange(async (v) => {
            p.scope.tags = splitList(v);
            await this.save();
          });
        });
      }
      new Setting(box).setName("排除文件夹").addText((t) => {
        t.setPlaceholder("Templates, Archive").setValue((p.scope.excludeFolders || []).join(",")).onChange(async (v) => {
          p.scope.excludeFolders = splitList(v);
          await this.save();
        });
      });

      const deliverRow = new Setting(box).setName("投递方式").setDesc("私聊需模式 B；不可用时自动降级为群内 @");
      deliverRow.addDropdown((d) => {
        d.addOption("dm", "私聊").addOption("group", "群内 @").addOption("both", "两者都发");
        d.setValue(p.delivery).onChange(async (v) => { p.delivery = v as Plan["delivery"]; await this.save(); });
      });
      deliverRow.addDropdown((d) => {
        d.addOption("ignore", "未分配：不发送（推荐）");
        d.addOption("list", "未分配：只在汇总里列出");
        d.addOption("fallback", "未分配：发给兜底人");
        d.setValue(p.unassigned).onChange(async (v) => { p.unassigned = v as Plan["unassigned"]; await this.save(); });
      });

      new Setting(box).setName("自定义模板").setDesc("留空则用全局模板；填了就只对这个计划生效")
        .addButton((b) => {
          b.setButtonText("清空").onClick(async () => {
            p.template = "";
            await this.save();
            this.rerender();
          });
        });
      const planTpl = box.createEl("textarea", { cls: "tpd-preview" });
      planTpl.rows = 4;
      planTpl.addClass("tpd-full");
      planTpl.placeholder = "留空使用全局模板";
      planTpl.value = p.template || "";
      planTpl.onchange = async () => {
        p.template = planTpl.value.trim() ? planTpl.value : undefined;
        await this.save();
      };

      new Setting(box).setName("每人最多条目").addText((t) => {
        t.setValue(String(p.maxItemsPerPerson)).onChange(async (v) => {
          const n = Number(v);
          if (!isNaN(n) && n > 0) { p.maxItemsPerPerson = n; await this.save(); }
        });
      });

      const usable = s.channels.filter((c) => c.enabled && (p.channelIds.length === 0 || p.channelIds.includes(c.id)));
      if (s.channels.length === 0) {
        const warn = box.createDiv({ text: "尚未配置通道，该计划无法发送" });
        warn.addClass("tpd-err");
      } else if (usable.length === 0) {
        const warn = box.createDiv({ text: "没有可用通道：勾选的通道都已停用，该计划不会发送" });
        warn.addClass("tpd-err");
      }
      box.createDiv({ text: "使用通道（不勾选表示所有启用通道）", cls: "setting-item-description" });
      s.channels.forEach((ch) => {
        new Setting(box)
          .setName(ch.name + (ch.enabled ? "" : "（已停用）"))
          .addToggle((t) => {
            t.setValue(p.channelIds.includes(ch.id)).onChange(async (v) => {
              p.channelIds = v ? Array.from(new Set([...p.channelIds, ch.id])) : p.channelIds.filter((x) => x !== ch.id);
              await this.save();
              this.rerender();
            });
          });
      });

      const actions = new Setting(box);
      actions.addButton((b) => {
        b.setButtonText("预览").onClick(async () => {
          const report = await this.plugin.previewPlan(p);
          const text = report.previews.length
            ? report.previews.map((x) => "【" + x.target + "】\n" + x.text).join("\n\n————\n\n")
            : "没有可预览内容。" + (report.skipped || "");
          new PreviewModal(this.app, "预览 · " + p.name + "（" + report.taskCount + " 条任务）", text).open();
        });
      });
      actions.addButton((b) => {
        b.setButtonText("立即执行").setCta().onClick(async () => {
          b.setDisabled(true);
          const report = await this.plugin.runPlanNow(p);
          b.setDisabled(false);
          new Notice(this.plugin.reportText(report), 6000);
        });
      });
      actions.addButton((b) => {
        b.setButtonText("删除").onClick(async () => { s.plans.splice(idx, 1); await this.save(); this.rerender(); });
      });
    });
  }

  private renderLogs(): void {
    const { containerEl } = this;
    const secHost = containerEl;
    let sec: HTMLElement = secHost;
    const s = this.plugin.settings;
    sec = this.section(secHost, "发送日志", { open: false, badge: this.plugin.settings.logs.length + " 条" });
    new Setting(sec)
      .setDesc("最近 50 条")
      .addButton((b) => {
        b.setButtonText("清空").onClick(async () => { s.logs = []; await this.save(); this.rerender(); });
      });

    const box = sec.createDiv({ cls: "tpd-log" });
    if (s.logs.length === 0) {
      box.createDiv({ text: "暂无记录" });
      return;
    }
    for (const entry of s.logs.slice(0, 50)) {
      const line = box.createDiv();
      const time = new Date(entry.at).toLocaleString("zh-CN");
      line.setText(time + "  " + entry.plan + "  →  " + entry.channel + " / " + entry.target + "  " + (entry.ok ? "成功" : "失败") + (entry.message ? "：" + entry.message : ""));
      line.addClass(entry.ok ? "tpd-ok" : "tpd-fail");
    }
  }
}