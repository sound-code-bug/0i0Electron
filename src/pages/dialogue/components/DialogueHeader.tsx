import {
  Activity,
  Menu,
  Network,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import DialogueIconButton from "./DialogueIconButton";
import type { DialogueCharacter } from "../data";
import { attachUrl } from "@/utils/attach";

interface DialogueHeaderProps {
  leftOpen: boolean;
  /** 顶栏中央显示的会话名（纯展示） */
  title: string;
  /** 服务端虚拟生命快照：关系阶段 / 心情（纯展示） */
  persona?: { stage?: string; mood?: string; availability?: string } | null;
  roleplayCharacter?: DialogueCharacter;
  /** 角色头像缺失时的兜底文字 */
  fallbackAvatar?: string;
  browserOpen: boolean;
  /** 虚拟生命（情绪/关系/自主生活/身份状态）是否开启 */
  lifeEnabled: boolean;
  /** 积分为 0 时禁止开启虚拟生命 */
  lifeDisabled?: boolean;
  /** 开关请求进行中，防止重复点击 */
  lifeSaving?: boolean;
  /** 点击图标直接开启 / 关闭虚拟生命 */
  onToggleLife: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleBrowser: () => void;
  onOpenMemory: () => void;
}

/**
 * 顶栏保留「导航 + 身份」：会话列表、会话名、记忆、侧边浏览器、角色头像。
 * 对话模式类开关（流式 / 思考 / 视觉）与心跳、剧情提示留在输入区的「更多」里。
 */
export default function DialogueHeader({
  leftOpen,
  title,
  persona,
  roleplayCharacter,
  fallbackAvatar,
  browserOpen,
  lifeEnabled,
  lifeDisabled = false,
  lifeSaving = false,
  onToggleLife,
  onToggleLeft,
  onToggleRight,
  onToggleBrowser,
  onOpenMemory,
}: DialogueHeaderProps) {
  return (
    <header className="relative z-30 flex shrink-0 items-center gap-2 border-b border-(--dlg-border) bg-(--dlg-bg)/78 px-3 py-2 backdrop-blur-xl sm:px-4">
      <DialogueIconButton
        icon={Menu}
        label={leftOpen ? "收起常显会话列表" : "常显会话列表"}
        active={leftOpen}
        onClick={onToggleLeft}
        size="md"
      />

      {/* 绝对定位于顶栏中线，左右对称留白，避免受两侧按钮宽度影响而偏移 */}
      <div className="pointer-events-none absolute inset-0 flex min-w-0 flex-col items-center justify-center px-43">
        <span
          title={title}
          className="pointer-events-auto max-w-full truncate text-[13px] font-medium tracking-wide text-(--dlg-text)"
        >
          {title}
        </span>
        {persona && (persona.stage || persona.mood) && (
          <span className="pointer-events-auto max-w-full truncate text-[10px] leading-tight text-(--dlg-text-muted)">
            {[persona.stage, persona.mood].filter(Boolean).join(" · ")}
            {persona.availability === "asleep" ? " · 睡着了" : ""}
          </span>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenMemory}
          title="查看角色记忆"
          aria-label="查看角色记忆"
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--dlg-text-muted) transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
        >
          <Network className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleLife}
          disabled={lifeSaving || (lifeDisabled && !lifeEnabled)}
          aria-pressed={lifeEnabled}
          title={
            lifeDisabled && !lifeEnabled
              ? "积分为 0，无法开启虚拟生命"
              : lifeEnabled
                ? "虚拟生命已开启 · 点击关闭"
                : "点击开启虚拟生命"
          }
          aria-label={lifeEnabled ? "关闭虚拟生命" : "开启虚拟生命"}
          className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
            lifeDisabled && !lifeEnabled
              ? "cursor-not-allowed text-(--dlg-text-muted)/45 opacity-60"
              : lifeEnabled
                ? "cursor-pointer bg-(--color-accent)/15 text-(--color-accent)"
                : "cursor-pointer text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          }`}
        >
          <Activity className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleBrowser}
          aria-pressed={browserOpen}
          title={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          aria-label={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          className={`inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 ${
            browserOpen
              ? "bg-(--color-accent)/15 text-(--color-accent)"
              : "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          }`}
        >
          {browserOpen ? (
            <PanelRightClose
              className="size-4"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          ) : (
            <PanelRightOpen
              className="size-4"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
        </button>

        <button
          type="button"
          aria-label="打开角色与身份面板"
          onClick={onToggleRight}
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-(--dlg-border) text-[11px] text-(--dlg-text-muted) transition-colors outline-none hover:border-(--color-accent)/50 focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
        >
          {roleplayCharacter?.avatarUrl ? (
            <img
              src={attachUrl(roleplayCharacter.avatarUrl)}
              alt={roleplayCharacter.name}
              className="size-full rounded-full object-cover"
            />
          ) : (
            roleplayCharacter?.avatar || fallbackAvatar || "角"
          )}
        </button>
      </div>
    </header>
  );
}
