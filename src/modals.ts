import { App, Modal, Notice, Setting } from "obsidian";
import type { Owner } from "./types";
import { parseRoster, mergeOwners } from "./roster";
import type { MergePolicy } from "./roster";

export interface OwnersMergeResult {
  owners: Owner[];
  added: number;
  updated: number;
}

export class PreviewModal extends Modal {
  private title: string;
  private text: string;

  constructor(app: App, title: string, text: string) {
    super(app);
    this.title = title;
    this.text = text;
  }

  onOpen(): void {
    this.contentEl.createEl("h2", { text: this.title });
    const pre = this.contentEl.createEl("pre", { cls: "tpd-preview" });
    pre.setText(this.text);
    new Setting(this.contentEl).addButton((b) =>
      b.setButtonText("复制").onClick(async () => {
        await navigator.clipboard.writeText(this.text);
        new Notice("已复制");
      })
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ImportRosterModal extends Modal {
  private text = "";
  private policy: "add" | "update" | "replace" = "add";
  private onDone: (owners: Owner[]) => Promise<void>;
  private existing: Owner[];

  constructor(app: App, existing: Owner[], onDone: (owners: Owner[]) => Promise<void>) {
    super(app);
    this.existing = existing;
    this.onDone = onDone;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.createEl("h2", { text: "导入人员名册" });
    contentEl.createEl("p", {
      text: "粘贴 CSV / TSV，或选择文件。表头支持：姓名,手机号,钉钉用户ID,部门,是否启用,备注",
      cls: "setting-item-description",
    });

    const area = contentEl.createEl("textarea", { cls: "tpd-preview" });
    area.rows = 12;
    area.style.width = "100%";
    area.placeholder = "姓名,手机号,钉钉用户ID,部门,是否启用,备注\n张三,13800000000,manager1234,研发,是,";
    area.oninput = () => { this.text = area.value; };

    const fileInput = contentEl.createEl("input", { type: "file" });
    fileInput.accept = ".csv,.tsv,.txt,.json";
    fileInput.onchange = async () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      const raw = await f.text();
      if (raw.trim().startsWith("[")) {
        try {
          const arr = JSON.parse(raw) as Owner[];
          const rows = ["姓名,手机号,钉钉用户ID,部门,是否启用,备注"];
          for (const o of arr) {
            rows.push([o.name, o.mobile || "", o.userId || "", o.dept || "", o.enabled === false ? "否" : "是", o.note || ""].join(","));
          }
          area.value = rows.join("\n");
        } catch {
          area.value = raw;
        }
      } else {
        area.value = raw;
      }
      this.text = area.value;
      new Notice("已读取文件，请点击「解析预览」");
    };

    new Setting(contentEl)
      .setName("冲突处理")
      .addDropdown((d) => {
        d.addOption("add", "仅新增，忽略已存在");
        d.addOption("update", "更新已存在，新增缺失");
        d.addOption("replace", "全量覆盖（先清空）");
        d.setValue(this.policy).onChange((v) => (this.policy = v as typeof this.policy));
      });

    const info = contentEl.createEl("pre", { cls: "tpd-preview" });
    info.setText("尚未解析");

    new Setting(contentEl)
      .addButton((b) =>
        b.setButtonText("解析预览").onClick(() => {
          const text = this.text || area.value;
          if (!text.trim()) {
            info.setText("内容为空");
            return;
          }
          const parsed = parseRoster(text);
          const merged: OwnersMergeResult = mergeOwners(this.existing, parsed.owners, this.policy);
          const lines = [
            `识别 ${parsed.owners.length} 人｜新增 ${merged.added}｜更新 ${merged.updated}`,
            parsed.errors.length ? "问题：\n- " + parsed.errors.join("\n- ") : "无问题",
            "",
            "预览：",
            ...merged.owners.slice(0, 20).map((o) => `${o.name}  手机:${o.mobile || "-"}  userId:${o.userId || "-"}  ${o.enabled ? "" : "[停用]"}`),
          ];
          info.setText(lines.join("\n"));
        })
      )
      .addButton((b) =>
        b.setButtonText("确认导入").setCta().onClick(async () => {
          const text = this.text || area.value;
          if (!text.trim()) {
            new Notice("内容为空");
            return;
          }
          const parsed = parseRoster(text);
          if (parsed.owners.length === 0) {
            new Notice(parsed.errors[0] || "未识别到人员");
            return;
          }
          const merged = mergeOwners(this.existing, parsed.owners, this.policy);
          await this.onDone(merged.owners);
          new Notice(`导入完成：新增 ${merged.added}，更新 ${merged.updated}`);
          this.close();
        })
      );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
