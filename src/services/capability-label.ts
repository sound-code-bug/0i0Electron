/**
 * 扩展中心的分类与类型文案。
 *
 * 取值与后台保持一致：
 * - 技能分类 = 后台 Skill 的 category 枚举
 * - 工具分类 = 后台 Tool 的 category 枚举
 * 旧数据里用户自填的分类（如「战斗」）不在枚举中，直接原样展示。
 */

export interface CategoryOption {
  /** 提交给后端的值 */
  value: string;
  /** 完整中文名 */
  label: string;
  /** 卡片/胶囊上使用的短名 */
  short: string;
}

export const SKILL_CATEGORY_OPTIONS: CategoryOption[] = [
  { value: "text", label: "文本处理", short: "文本" },
  { value: "code", label: "代码工程", short: "代码" },
  { value: "data", label: "数据分析", short: "数据" },
  { value: "image", label: "图像处理", short: "图像" },
  { value: "search", label: "网络检索", short: "检索" },
  { value: "system", label: "系统操作", short: "系统" },
  { value: "knowledge", label: "知识检索", short: "知识" },
  { value: "reasoning", label: "推理规划", short: "推理" },
  { value: "other", label: "其他", short: "其他" },
];

export const TOOL_CATEGORY_OPTIONS: CategoryOption[] = [
  { value: "web", label: "网页与浏览器", short: "网页" },
  { value: "desktop", label: "桌面与文件", short: "桌面" },
  { value: "system", label: "系统与终端", short: "系统" },
  { value: "content", label: "内容与记忆", short: "内容" },
  { value: "communication", label: "通讯", short: "通讯" },
  { value: "automation", label: "自动化", short: "自动化" },
  { value: "data", label: "数据", short: "数据" },
  { value: "media", label: "媒体", short: "媒体" },
  { value: "other", label: "其他", short: "其他" },
];

function findOption(
  options: CategoryOption[],
  value?: null | string,
): CategoryOption | undefined {
  const raw = (value ?? "").trim();
  if (!raw) return undefined;
  return options.find((option) => option.value === raw);
}

/** 技能分类：命中枚举用中文名，历史自填值原样返回 */
export function skillCategoryLabel(value?: null | string): string {
  const raw = (value ?? "").trim();
  if (!raw) return "未分类";
  return findOption(SKILL_CATEGORY_OPTIONS, raw)?.label ?? raw;
}

/** 工具分类：命中枚举用中文名，历史自填值原样返回 */
export function toolCategoryLabel(value?: null | string): string {
  const raw = (value ?? "").trim();
  if (!raw) return "未分类";
  return findOption(TOOL_CATEGORY_OPTIONS, raw)?.label ?? raw;
}

/** 按扩展类型取分类文案 */
export function extensionCategoryLabel(
  extensionType?: string,
  category?: null | string,
): string {
  return extensionType === "tool"
    ? toolCategoryLabel(category)
    : skillCategoryLabel(category);
}

export function extensionTypeLabel(extensionType?: string): string {
  return extensionType === "tool" ? "工具" : "技能";
}

/** 描述里的扩展类型：技能负责方法，工具负责执行 */
export function extensionTypeHint(extensionType?: string): string {
  return extensionType === "tool" ? "执行能力" : "方法能力";
}
