import type { Skill } from "@/services/skill-catalog";

/**
 * 扩展目录图标覆盖层。
 *
 * 后端返回的 icon 长期复用少数几个通用 SVG，且部分资源在附件服务上不存在；
 * 这里按调用名把技能与工具映射到本地矢量图标，让目录里每项都有可辨识的图形。
 * 没有匹配项时仍沿用服务端字段，保留自定义扩展上传的图标。
 */
const SKILL_ICONS: Record<string, string> = {
  "retro-report": "retro",
  "interview-drill": "interview",
  "competitor-table": "compare",
  "translate-terms": "translate",
  "excel-formula": "excel",
  "sql-generator": "sql",
  "data-quick-analysis": "analysis",
  "contract-risk": "risk",
  "resume-polish": "resume",
  "email-rewrite": "email",
  "weekly-report": "weekly",
  "meeting-minutes": "meeting",
  "competitor-brief": "compare",
  "web-research": "research",
  "article-digest": "digest",
  "copy-polisher": "polish",
  "qr-assistant": "qr",
  "holiday-planner": "holiday",
  "currency-compare": "currency",
  "weather-briefing": "weather",
  // 工具目录与技能共用扩展卡片，这里按调用名匹配独立的矢量图标。
  crossref_doi: "tool-doi",
  github_repo: "tool-github-repo",
  github_user: "tool-github-user",
  ip_lookup: "tool-ip",
  hitokoto_quote: "tool-quote",
  world_clock: "tool-world-clock",
  qr_code: "tool-qr",
  public_holidays: "tool-holiday",
  weather_now: "tool-weather",
  quick_translate: "tool-translate",
  currency_rates: "tool-currency",
  crossref_work: "tool-paper",
  color_info: "tool-color",
  "meeting-insights": "feat-meeting",
  "file-organizer": "feat-file",
  "content-research-writer": "feat-writing",
  "internal-comms": "feat-comms",
  "invoice-organizer": "feat-invoice",
  "raffle-winner-picker": "feat-raffle",
  "domain-name-brainstormer": "feat-domain",
  "theme-factory": "feat-theme",
  "daily-quote": "feat-quote",
  "decision-coin-flip": "feat-decision",
};

/** 内置技能按 ID 再兜底一次，兼容后端没有返回 call_name 的旧数据。 */
const SKILL_ICON_IDS: Record<number, string> = {
  9045: "retro",
  9044: "interview",
  9043: "compare",
  9042: "translate",
  9041: "excel",
  9040: "sql",
  9039: "analysis",
  9038: "risk",
  9037: "resume",
  9036: "email",
  9035: "weekly",
  9034: "meeting",
  9021: "compare",
  9019: "research",
  9018: "digest",
  9017: "polish",
  9016: "qr",
  9015: "holiday",
  9014: "currency",
  9013: "weather",
  131: "tool-doi",
  128: "tool-github-repo",
  129: "tool-github-user",
  117: "tool-ip",
  127: "tool-quote",
  134: "tool-world-clock",
  116: "tool-qr",
  115: "tool-holiday",
  71: "tool-weather",
  133: "tool-translate",
  114: "tool-currency",
  130: "tool-paper",
  132: "tool-color",
};

/** 返回技能/工具图标的展示 URL；按调用名映射到内置矢量图标。 */
export function skillIconUrl(
  skill: Pick<Skill, "id" | "call_name" | "name" | "icon">,
): string {
  const key =
    skill.call_name?.trim().toLowerCase() || skill.name?.trim().toLowerCase();
  const glyph = (key && SKILL_ICONS[key]) || SKILL_ICON_IDS[skill.id];
  return glyph ? `/icons/skills/${glyph}.svg` : skill.icon?.trim() || "";
}
