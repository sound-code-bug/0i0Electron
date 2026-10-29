import {
  Brain,
  Camera,
  Menu,
  Network,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  Waves,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import DialogueIconButton from "./DialogueIconButton";
import type { DialogueCharacter } from "../data";
import { attachUrl } from "@/utils/attach";
import {
  TERMINAL_APPROVAL_MODE_OPTIONS,
  type TerminalApprovalMode,
} from "@/services/terminal-approval-mode";

interface DialogueHeaderProps {
  leftOpen: boolean;
  streamMode: boolean;
  thinkingMode: boolean;
  cameraSessionActive: boolean;
  terminalApprovalMode: TerminalApprovalMode;
  browserOpen: boolean;
  roleplayCharacter?: DialogueCharacter;
  /** 角色头像缺失时的兜底文字 */
  fallbackAvatar?: string;
  onToggleLeft: () => void;
  onToggleStreamMode: () => void;
  onToggleThinkingMode: () => void;
  onToggleCameraSession: () => void;
  onTerminalApprovalModeChange: (mode: TerminalApprovalMode) => void;
  onToggleBrowser: () => void;
  onToggleRight: () => void;
  /** 跳转到记忆页面 */
  onOpenMemory: () => void;
}

interface ModeButtonProps {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onClick: () => void;
}

function ModeButton({ icon: Icon, label, active, onClick }: ModeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-[11px] backdrop-blur-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 sm:px-3 ${
        active
          ? "border-(--color-accent)/45 bg-(--color-accent)/12 text-(--color-accent)"
          : "border-(--dlg-border) bg-(--dlg-panel) text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
      }`}
    >
      <Icon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

export default function DialogueHeader({
  leftOpen,
  streamMode,
  thinkingMode,
  cameraSessionActive,
  terminalApprovalMode,
  browserOpen,
  roleplayCharacter,
  fallbackAvatar,
  onToggleLeft,
  onToggleStreamMode,
  onToggleThinkingMode,
  onToggleCameraSession,
  onTerminalApprovalModeChange,
  onToggleBrowser,
  onToggleRight,
  onOpenMemory,
}: DialogueHeaderProps) {
  return (
    <header
      className={`absolute left-4 right-3 top-4 z-30 flex items-center justify-between gap-2 transition-[left] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] sm:right-4 sm:gap-3 ${
        leftOpen ? "min-[900px]:left-[296px]" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <DialogueIconButton
          icon={Menu}
          label={leftOpen ? "收起常显会话列表" : "常显会话列表"}
          active={leftOpen}
          onClick={onToggleLeft}
          size="md"
          className="border border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-md"
        />
        <ModeButton
          icon={Waves}
          label="流式对话"
          active={streamMode}
          onClick={onToggleStreamMode}
        />
        <ModeButton
          icon={Brain}
          label={thinkingMode ? "思考模式：开" : "思考模式：关"}
          active={thinkingMode}
          onClick={onToggleThinkingMode}
        />
        <ModeButton
          icon={Camera}
          label={cameraSessionActive ? "视觉：开" : "视觉：关"}
          active={cameraSessionActive}
          onClick={onToggleCameraSession}
        />
        <label
          title={TERMINAL_APPROVAL_MODE_OPTIONS.find(
            (option) => option.value === terminalApprovalMode,
          )?.description}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[11px] backdrop-blur-md transition-colors sm:px-3 ${
            terminalApprovalMode === "full"
              ? "border-red-500/45 bg-red-500/10 text-red-500"
              : terminalApprovalMode === "auto"
                ? "border-(--color-accent)/45 bg-(--color-accent)/12 text-(--color-accent)"
                : "border-(--dlg-border) bg-(--dlg-panel) text-(--dlg-text-muted)"
          }`}
        >
          <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.8} />
          <select
            value={terminalApprovalMode}
            aria-label="终端命令审核模式"
            onChange={(event) =>
              onTerminalApprovalModeChange(
                event.target.value as TerminalApprovalMode,
              )
            }
            className="cursor-pointer bg-transparent text-[11px] text-inherit outline-none"
          >
            {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenMemory}
          title="查看角色记忆"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-2 text-[11px] text-(--dlg-text-muted) backdrop-blur-md transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 sm:px-3"
        >
          <Network className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          <span className="hidden sm:inline">记忆</span>
        </button>

        <button
          type="button"
          onClick={onToggleBrowser}
          aria-pressed={browserOpen}
          title={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-[11px] backdrop-blur-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 sm:px-3 ${
            browserOpen
              ? "border-(--color-accent)/45 bg-(--color-accent)/12 text-(--color-accent)"
              : "border-(--dlg-border) bg-(--dlg-panel) text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          }`}
        >
          {browserOpen ? (
            <PanelRightClose
              className="size-3.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          ) : (
            <PanelRightOpen
              className="size-3.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
          <span className="hidden sm:inline">
            {browserOpen ? "收起浏览器" : "侧边浏览器"}
          </span>
        </button>

        <button
          type="button"
          aria-label="打开角色与身份面板"
          onClick={onToggleRight}
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-(--dlg-border) bg-(--dlg-panel) text-[11px] text-(--dlg-text-muted) backdrop-blur-md transition-colors outline-none hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
        >
          {roleplayCharacter?.avatarUrl ? (
            <img
              src={attachUrl(roleplayCharacter.avatarUrl)}
              alt={roleplayCharacter.name}
              className="size-full rounded-lg object-cover"
            />
          ) : (
            roleplayCharacter?.avatar || fallbackAvatar || "角"
          )}
        </button>
      </div>
    </header>
  );
}
