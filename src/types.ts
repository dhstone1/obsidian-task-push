export type PlanType = "summary" | "assign" | "overdue" | "status";
export type DeliveryMode = "dm" | "group" | "both";
export type ScopeMode = "vault" | "folder" | "tag";
export type Priority = "highest" | "high" | "medium" | "low" | "lowest" | "none";
export type OwnerSource = "tag" | "field" | "emoji" | "suffix" | "frontmatter" | "folder";

export interface Owner {
  name: string;
  mobile?: string;
  userId?: string;
  dept?: string;
  enabled: boolean;
  note?: string;
}

export interface OwnerRule {
  type: "folder" | "tag";
  value: string;
  owner: string;
}

export interface Channel {
  id: string;
  name: string;
  type: "group" | "app" | "self";
  aiTag?: boolean;
  webhook?: string;
  secret?: string;
  keyword?: string;
  clientId?: string;
  clientSecret?: string;
  robotCode?: string;
  enabled: boolean;
}

export interface PlanSchedule {
  mode: "daily" | "weekly" | "cron";
  days: number[];
  time: string;
  cron?: string;
  skipWeekend: boolean;
}

export interface PlanScope {
  mode: ScopeMode;
  folders: string[];
  tags: string[];
  excludeFolders: string[];
  excludeTags: string[];
}

export interface Plan {
  id: string;
  name: string;
  type: PlanType;
  schedule: PlanSchedule;
  scope: PlanScope;
  delivery: DeliveryMode;
  channelIds: string[];
  maxItemsPerPerson: number;
  sendWhenEmpty: boolean;
  unassigned: "list" | "fallback" | "ignore";
  template?: string;
  enabled: boolean;
  lastRunAt?: number;
}

export interface MessageTemplateSet {
  summary: string;
  assign: string;
  overdue: string;
  status: string;
  footer: string;
}

export interface SendLogEntry {
  at: number;
  plan: string;
  channel: string;
  target: string;
  ok: boolean;
  code?: string;
  message?: string;
}

export interface TaskPushSettings {
  version: number;
  mode: "A" | "B";
  owners: Owner[];
  channels: Channel[];
  plans: Plan[];
  ownerRules: OwnerRule[];
  templates: MessageTemplateSet;
  atStyle: "name" | "mobile";
  folderOwners?: { path: string; owner: string }[];
  suffixOwner: boolean;
  quietHours: { enabled: boolean; start: string; end: string };
  dedupeHours: number;
  sendIntervalMs: number;
  sendWhenEmpty: boolean;
  logs: SendLogEntry[];
  fingerprints: Record<string, number>;
}

export interface TaskItem {
  file: string;
  line: number;
  raw: string;
  text: string;
  completed: boolean;
  cancelled: boolean;
  due?: string;
  scheduled?: string;
  start?: string;
  effDate?: string;
  heading?: string;
  headingLevel?: number;
  doneAt?: string;
  priority: Priority;
  tags: string[];
  owner?: string;
  ownerSource?: OwnerSource;
  ownerSuffix?: string;
  textSuffixTrimmed?: string;
  ownerConflicts: string[];
  overdueDays: number;
}

export interface SendResult {
  ok: boolean;
  code?: string;
  message?: string;
}

export interface RenderContext {
  now: Date;
  vaultName: string;
  overdueOnly?: boolean;
}
