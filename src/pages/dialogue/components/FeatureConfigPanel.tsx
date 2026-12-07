import { FolderOpen, Monitor, Sparkles } from "lucide-react";

/**
 * 「功能配置」里的虚拟生命开关。
 *
 * 放在系统权限上面：先决定"要不要她有生活"，再决定"她能做什么"。
 */
export default function FeatureConfigPanel({
  lifeEnabled,
  onToggleLife,
  computerAwarenessEnabled,
  onToggleComputerAwareness,
}: {
  lifeEnabled: boolean;
  onToggleLife: () => void;
  computerAwarenessEnabled: boolean;
  onToggleComputerAwareness: () => void;
}) {
  const desktopAvailable =
    typeof window !== "undefined" &&
    Boolean(window.desktopTools || window.terminalTools);
  const awarenessAvailable = desktopAvailable;
  const awarenessActive = computerAwarenessEnabled && awarenessAvailable;

  return (
    <div className="mb-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-(--dlg-text)">
          角色功能
        </span>
        <span className="text-[9.5px] text-(--dlg-text-faint)">
          按会话保存
        </span>
      </div>
      <div className="overflow-hidden rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface)/55 divide-y divide-(--dlg-border-soft)">
        <button
          type="button"
          onClick={onToggleLife}
          role="switch"
          aria-checked={lifeEnabled}
          className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-(--dlg-hover)/60"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--dlg-text)">
              <Sparkles
                className={`size-3.5 ${lifeEnabled ? "text-(--color-accent)" : "text-(--dlg-text-muted)"}`}
              />
              让她有自己的生活
            </span>
            <span className="mt-1 block text-[10px] leading-relaxed text-(--dlg-text-muted)">
              保留情绪、关系、记忆和独处活动；关闭后只按角色设定回应。
            </span>
          </span>
          <span
            className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              lifeEnabled ? "bg-(--color-accent)" : "bg-(--dlg-border)"
            }`}
          >
            <span
              className={`size-4 rounded-full bg-white transition-transform ${
                lifeEnabled ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleComputerAwareness}
          role="switch"
          aria-checked={awarenessActive}
          aria-disabled={!lifeEnabled || !awarenessAvailable}
          disabled={!lifeEnabled || !awarenessAvailable}
          className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-(--dlg-hover)/60 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-(--dlg-text)">
              <FolderOpen
                className={`size-3.5 ${
                  awarenessActive
                    ? "text-(--color-accent)"
                    : "text-(--dlg-text-muted)"
                }`}
              />
              允许访问电脑
            </span>
            <span className="mt-1 block text-[10px] leading-relaxed text-(--dlg-text-muted)">
              文件、终端、浏览器和系统能力全部开放，系统目录除外。
            </span>
            <span className="mt-1 flex items-center gap-1 text-[9px] leading-relaxed text-(--dlg-text-faint)">
              <Monitor className="size-3" />
              {!desktopAvailable
                ? " 仅桌面客户端可用。"
                : " 写入操作会在执行前请求你的确认。"}
            </span>
          </span>
          <span
            className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              awarenessActive
                ? "bg-(--color-accent)"
                : "bg-(--dlg-border)"
            }`}
          >
            <span
              className={`size-4 rounded-full bg-white transition-transform ${
                awarenessActive ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-(--dlg-text-muted)">
        关闭虚拟生命会同时收回电脑访问权限。
      </p>
    </div>
  );
}
