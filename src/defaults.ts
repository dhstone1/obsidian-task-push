import type { Channel, Owner, OwnerRule, Plan, TaskPushSettings } from "./types";
import { DEFAULT_TEMPLATES } from "./templates";
import { uid } from "./util";

export function defaultPlan(name: string, type: Plan["type"], time: string): Plan {
  return {
    id: uid(),
    name,
    type,
    schedule: { mode: "weekly", days: [1, 2, 3, 4, 5], time, skipWeekend: true },
    scope: { mode: "vault", folders: [], tags: [], excludeFolders: [], excludeTags: [] },
    delivery: type === "summary" ? "both" : "dm",
    channelIds: [],
    maxItemsPerPerson: 20,
    sendWhenEmpty: false,
    unassigned: "ignore",
    enabled: true,
  };
}

export function defaultChannel(): Channel {
  return { id: uid(), name: "新通道", type: "group", webhook: "", secret: "", keyword: "", enabled: true };
}

export function defaultOwner(): Owner {
  return { name: "", enabled: true };
}

export function defaultSettings(): TaskPushSettings {
  return {
    version: 1,
    mode: "A",
    owners: [],
    channels: [],
    ownerRules: [],
    templates: { ...DEFAULT_TEMPLATES },
    atStyle: "name",
    suffixOwner: true,
    plans: [defaultPlan("每日待办提醒", "assign", "09:30"), defaultPlan("每日汇总", "summary", "18:30")],
    quietHours: { enabled: true, start: "22:00", end: "08:00" },
    dedupeHours: 12,
    sendIntervalMs: 2000,
    sendWhenEmpty: false,
    logs: [],
    fingerprints: {},
  };
}

function migrateRules(raw: Partial<TaskPushSettings>): OwnerRule[] {
  if (raw.ownerRules && raw.ownerRules.length) return raw.ownerRules;
  const legacy = raw.folderOwners || [];
  return legacy
    .filter((r) => r && r.path)
    .map((r) => ({ type: "folder" as const, value: r.path, owner: r.owner }));
}

export function mergeSettings(raw: Partial<TaskPushSettings> | null): TaskPushSettings {
  const base = defaultSettings();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    quietHours: { ...base.quietHours, ...(raw.quietHours || {}) },
    owners: raw.owners || [],
    channels: raw.channels || [],
    ownerRules: migrateRules(raw),
    templates: { ...DEFAULT_TEMPLATES, ...(raw.templates || {}) },
    atStyle: raw.atStyle === "mobile" ? "mobile" : "name",
    suffixOwner: raw.suffixOwner !== false,
    plans: (raw.plans || base.plans).map((p) => ({
      ...defaultPlan(p.name, p.type, "09:30"),
      ...p,
      schedule: { ...defaultPlan(p.name, p.type, "09:30").schedule, ...(p.schedule || {}) },
      scope: { ...defaultPlan(p.name, p.type, "09:30").scope, ...(p.scope || {}) },
    })),
    logs: raw.logs || [],
    fingerprints: raw.fingerprints || {},
  };
}
