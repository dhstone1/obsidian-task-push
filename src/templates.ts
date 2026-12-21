export interface MessageTemplates {
  summary: string;
  assign: string;
  overdue: string;
  status: string;
  footer: string;
}

export const DEFAULT_FOOTER = "—— 任务助手 · {{time}}";

export const DEFAULT_TEMPLATES: MessageTemplates = {
  summary: [
    "### {{title}} {{date}}",
    "",
    "> {{summaryLine}}",
    "",
    "**按人汇总**",
    "{{byOwner}}",
    "",
    "{{todayDone}}",
    "{{overdueList}}",
    "",
    "{{footer}}",
  ].join("\n"),

  assign: [
    "{{owner}}，你有 {{count}} 项未完成{{overdueNote}}：",
    "",
    "{{items}}",
    "{{more}}",
    "",
    "{{footer}}",
  ].join("\n"),

  overdue: [
    "{{owner}}，你有 {{count}} 项逾期任务：",
    "",
    "{{items}}",
    "{{more}}",
    "",
    "{{footer}}",
  ].join("\n"),

  status: [
    "📡 {{title}}（责任人提醒）（{{date}}）",
    "{{groups}}",
  ].join("\n"),

  footer: DEFAULT_FOOTER,
};

export interface PlaceholderDoc {
  key: string;
  desc: string;
  where: string;
}

export const PLACEHOLDERS: PlaceholderDoc[] = [
  { key: "{{title}}", desc: "计划 / 报告名称", where: "全部" },
  { key: "{{date}}", desc: "日期 YYYY-MM-DD", where: "全部" },
  { key: "{{time}}", desc: "时间 HH:mm", where: "全部" },
  { key: "{{footer}}", desc: "页脚（取自「页脚模板」）", where: "汇总 / 分派 / 逾期" },
  { key: "{{summaryLine}}", desc: "统计行：总任务｜已完成｜未完成｜逾期", where: "汇总" },
  { key: "{{byOwner}}", desc: "按人汇总列表", where: "汇总" },
  { key: "{{todayDone}}", desc: "今日完成块（无内容时为空）", where: "汇总" },
  { key: "{{overdueList}}", desc: "逾期任务块（无内容时为空）", where: "汇总" },
  { key: "{{total}}", desc: "任务总数", where: "汇总" },
  { key: "{{done}}", desc: "已完成数", where: "汇总" },
  { key: "{{open}}", desc: "未完成数", where: "汇总" },
  { key: "{{overdue}}", desc: "逾期数", where: "汇总" },
  { key: "{{owner}}", desc: "负责人姓名", where: "分派 / 逾期" },
  { key: "{{count}}", desc: "任务条数", where: "分派 / 逾期 / 状态清单" },
  { key: "{{overdueCount}}", desc: "其中逾期条数", where: "分派" },
  { key: "{{overdueNote}}", desc: "「（N 项已逾期）」或空", where: "分派" },
  { key: "{{items}}", desc: "任务条目（每行 • 🔴/🟡/🟠/⚪ …）", where: "分派 / 逾期" },
  { key: "{{more}}", desc: "「…还有 N 项」或空", where: "分派 / 逾期" },
  { key: "{{groups}}", desc: "按「标题（文件）」分组的整块内容", where: "状态清单" },
]

export function applyTemplate(tpl: string, vars: Record<string, string>): string {
  const out = (tpl || "").replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined ? "" : v;
  });
  const normalized = out
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return hardenLineBreaks(normalized);
}

/**
 * 钉钉的 Markdown 渲染会忽略单个换行，导致条目挤成一行。
 * 给每个非空行补两个行尾空格（Markdown 强制换行），保证逐行显示。
 */
export function hardenLineBreaks(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() === "" ? "" : line + "  "))
    .join("\n");
}
