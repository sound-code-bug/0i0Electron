import { useEffect, useRef, useState } from "react";
import { Monitor } from "lucide-react";

/**
 * "0i0 正在操作你的电脑" 全局横幅。
 *
 * 规则：
 * - 任何一个 desktop_control 或 wechat_send 工具处于 running 时开始显示；
 * - 所有工具轮结束后延迟 1.5 秒才隐藏，避免轮间间隙闪现；
 * - 整轮对话结束（isSending=false）时立即隐藏。
 */
interface ComputerUseBannerProps {
  /** 当前轮次是否仍在发送中 */
  isSending: boolean;
  /** 当前所有工具记录（含历史轮次） */
  tools: Array<{ name: string; status: string }>;
}

const DESKTOP_TOOL_NAMES = new Set(["desktop_control", "wechat_send"]);

export default function ComputerUseBanner({
  isSending,
  tools,
}: ComputerUseBannerProps) {
  const [visible, setVisible] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const everTriggeredRef = useRef(false);

  const hasRunningDesktopTool = tools.some(
    (tool) => DESKTOP_TOOL_NAMES.has(tool.name) && tool.status === "running",
  );
  const hasAnyDesktopTool = tools.some((tool) =>
    DESKTOP_TOOL_NAMES.has(tool.name),
  );

  useEffect(() => {
    if (hasRunningDesktopTool) {
      everTriggeredRef.current = true;
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setVisible(true);
      return;
    }

    // 不再发送 → 立即隐藏
    if (!isSending) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setVisible(false);
      everTriggeredRef.current = false;
      return;
    }

    // 仍在发送但当前没有 running 的桌面工具：延迟隐藏，填补轮间间隙
    if (everTriggeredRef.current && hasAnyDesktopTool && hideTimerRef.current === null) {
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        setVisible(false);
        everTriggeredRef.current = false;
      }, 1500);
    }
  }, [hasRunningDesktopTool, hasAnyDesktopTool, isSending]);

  useEffect(
    () => () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    },
    [],
  );

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[200] flex justify-center py-2">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-(--color-accent)/30 bg-(--color-bg-secondary)/95 px-4 py-2.5 shadow-lg backdrop-blur-xl">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-accent)/60" />
          <span className="relative inline-flex size-2 rounded-full bg-(--color-accent)" />
        </span>
        <Monitor className="size-4 text-(--color-accent)" />
        <span className="text-[12px] font-medium text-(--color-text-primary)">
          0i0 正在操作你的电脑
        </span>
        <span className="text-[11px] text-(--color-text-secondary)">
          请勿移动鼠标和键盘
        </span>
      </div>
    </div>
  );
}
