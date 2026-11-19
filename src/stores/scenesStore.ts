import { create } from "zustand";

/* ───────── 类型 ───────── */

export interface SceneItem {
  id: number;
  name: string;
  /** 技能的中文展示名 */
  display_name?: string;
  /** 技能的英文调用名 */
  call_name?: string;
  categoryName?: string;
  description: string;
  /** 角色性别：male / female / other，空字符串表示未设置 */
  gender?: string;
  avatar?: string;
  cover?: string;
  image?: string;
  /** 1 角色 / 2 剧情 / 3 技能 */
  category: 1 | 2 | 3;
  useCount: number;
  auditStatus?: number;
  /** 审核驳回原因 */
  auditReason?: string;
  /* 编辑表单字段 */
  identity?: string;
  personality?: string;
  /** 角色立场：我看重什么 / 我看不惯什么 / 我不会让步的 */
  stance?: string;
  storySetting?: string;
  userSetting?: string;
  narration?: string;
  openingLines?: string[];
  tags?: string[];
  participantAgentIds?: number[];
  /** 剧情参与角色的简要信息 */
  participantAgents?: Array<{ id: number; name: string; avatar?: string }>;
  prompt?: string;
  /* 技能专属字段（category = 3） */
  /** 主动 / 被动 / 终极 */
  skillType?: string;
  skillCategory?: string;
  version?: string;
  triggers?: string[];
  /** 技能来源：导入 md / 导入压缩包 / 自定义填写 */
  importSource?: "md" | "zip" | "custom";
  /** 技能创建来源：user = 用户创建，agent = Agent 自行创建 */
  skillOrigin?: "user" | "agent";
  /** 是否允许点击「上传」提交审核（草稿 / 已驳回） */
  canSubmit?: boolean;
}

export const LABEL: Record<number, string> = { 1: "角色", 2: "剧情", 3: "技能" };

/* ───────── 状态 ───────── */

interface ScenesState {
  items: SceneItem[];
  setItems: (items: SceneItem[]) => void;
  /** 新增创作，返回新 id */
  addItem: (item: Omit<SceneItem, "id">) => number;
  /** 按 id 更新创作 */
  updateItem: (id: number, patch: Partial<SceneItem>) => void;
}

/** 我的创作列表状态：创建页与列表页共享，保证跳转后数据不丢失。 */
export const useScenesStore = create<ScenesState>((set, get) => ({
  items: [],
  setItems: (items) => set({ items }),
  addItem: (item) => {
    const id = get().items.reduce((max, i) => Math.max(max, i.id), 0) + 1;
    set({ items: [{ ...item, id }, ...get().items] });
    return id;
  },
  updateItem: (id, patch) =>
    set({
      items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }),
}));
