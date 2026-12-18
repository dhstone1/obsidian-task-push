import { App, TFile } from "obsidian";
import type { OwnerRule, PlanScope, TaskItem } from "./types";
import { parseFile } from "./taskParser";

const DEFAULT_EXCLUDE = [".trash/", ".git/", "node_modules/"];

function inFolders(path: string, folders: string[]): boolean {
  if (folders.length === 0) return true;
  return folders.some((f) => {
    const dir = f.replace(/^\/+|\/+$/g, "");
    return dir === "" || path === dir || path.startsWith(dir + "/");
  });
}

function normTag(t: string): string {
  return (t.startsWith("#") ? t : "#" + t).toLowerCase();
}

function normPath(p: string): string {
  return (p || "").replace(/^\/+|\/+$/g, "");
}

export interface ScanResult {
  tasks: TaskItem[];
  scannedFiles: number;
}

function ruleOwner(filePath: string, taskTags: string[], fileTags: string[], rules: OwnerRule[]): string | undefined {
  const folderHits = rules
    .filter((r) => r && r.type === "folder" && r.owner && normPath(r.value) !== "")
    .filter((r) => {
      const p = normPath(r.value);
      return filePath === p || filePath.startsWith(p + "/");
    })
    .sort((a, b) => normPath(b.value).length - normPath(a.value).length);
  if (folderHits.length) return folderHits[0].owner;

  const tagHits = rules
    .filter((r) => r && r.type === "tag" && r.owner && (r.value || "").trim() !== "")
    .filter((r) => {
      const tag = normTag(r.value.trim());
      return taskTags.includes(tag) || fileTags.includes(tag);
    });
  if (tagHits.length) return tagHits[0].owner;
  return undefined;
}

export async function scanVault(
  app: App,
  scope: PlanScope,
  rules: OwnerRule[] = []
  ,suffixOwner: boolean = true
  ,rosterNames: string[] = []
): Promise<ScanResult> {
  const files = app.vault.getMarkdownFiles();
  const configDir = (app.vault.configDir || ".obsidian").replace(/^\/+|\/+$/g, "") + "/";
  const exclude = [configDir].concat(DEFAULT_EXCLUDE, scope.excludeFolders || []);
  const excludeTags = (scope.excludeTags || []).map(normTag);
  const includeTags = (scope.tags || []).map(normTag);
  const all: TaskItem[] = [];
  let scanned = 0;

  for (const file of files) {
    if (exclude.some((e) => e && file.path.startsWith(e.replace(/^\/+/, "")))) continue;
    if (scope.mode === "folder" && !inFolders(file.path, scope.folders)) continue;

    let content: string;
    try {
      content = await app.vault.cachedRead(file);
    } catch {
      continue;
    }
    scanned++;
    const parsed = parseFile(file.path, content, new Date(), { suffixOwner, rosterNames });
    const fileTags = parsed.frontmatterTags.map(normTag);

    for (const t of parsed.tasks) {
      const taskTags = t.tags.map(normTag);
      if (!t.owner && rules.length) {
        const owner = ruleOwner(file.path, taskTags, fileTags, rules);
        if (owner) {
          t.owner = owner;
          t.ownerSource = "folder";
        }
      }
      if (excludeTags.length && (taskTags.some((x) => excludeTags.includes(x)) || fileTags.some((x) => excludeTags.includes(x)))) continue;
      if (scope.mode === "tag") {
        const hit = includeTags.some((x) => taskTags.includes(x) || fileTags.includes(x));
        if (!hit) continue;
      }
      all.push(t);
    }
  }

  return { tasks: all, scannedFiles: scanned };
}

export function openTask(app: App, task: TaskItem): void {
  const file = app.vault.getAbstractFileByPath(task.file);
  if (file instanceof TFile) {
    void app.workspace.getLeaf(false).openFile(file, { eState: { line: task.line - 1 } });
  }
}
