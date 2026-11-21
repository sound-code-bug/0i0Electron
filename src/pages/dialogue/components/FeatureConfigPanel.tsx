import { Eye, EyeOff } from "lucide-react";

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
    typeof window !== "undefined" && Boolean(window.desktopControl);

  return (
    <div className="mb-4">
      <div className="mb-2 text-[10px] uppercase tracking-wider text-(--dlg-text-faint)">
        虚拟生命
      </div>
      <button
        type="button"
        onClick={onToggleLife}
        role="switch"
        aria-checked={lifeEnabled}
        className="flex w-full items-start justify-between gap-3 rounded-xl border border-(--dlg-border) p-3 text-left transition-colors hover:bg-(--dlg-hover)"
      >
        <span className="min-w-0">
          <span className="block text-[12.5px] text-(--dlg-text)">
            让她有自己的生活
          </span>
          <span className="mt-1 block text-[11px] leading-relaxed text-(--dlg-text-muted)">
            开启后她会记得你、有情绪和关系、没对话时也在看书或写东西。
            关闭后只按角色设定回应，也不再主动开口。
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
        aria-checked={computerAwarenessEnabled}
        aria-disabled={!lifeEnabled || !desktopAvailable}
        disabled={!lifeEnabled || !desktopAvailable}
        className="mt-2 flex w-full items-start justify-between gap-3 rounded-xl border border-(--dlg-border) p-3 text-left transition-colors hover:bg-(--dlg-hover) disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-transparent"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-[12.5px] text-(--dlg-text)">
            {computerAwarenessEnabled ? (
              <Eye className="size-3.5 text-(--color-accent)" />
            ) : (
              <EyeOff className="size-3.5 text-(--dlg-text-muted)" />
            )}
            允许她看电脑
          </span>
          <span className="mt-1 block text-[11px] leading-relaxed text-(--dlg-text-muted)">
            她可以在觉得需要时自己看一眼当前屏幕，帮助理解你在做什么。
            只读查看：不会移动鼠标、点击或输入，也不会启动桌面控制。
          </span>
          <span className="mt-1.5 block text-[10px] leading-relaxed text-(--dlg-text-faint)">
            截图会随当轮工具结果发送给模型服务，本机不长期保存。
            {!desktopAvailable ? " 仅在 Electron 桌面客户端可用。" : ""}
          </span>
        </span>
        <span
          className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            computerAwarenessEnabled
              ? "bg-(--color-accent)"
              : "bg-(--dlg-border)"
          }`}
        >
          <span
            className={`size-4 rounded-full bg-white transition-transform ${
              computerAwarenessEnabled ? "translate-x-4" : "translate-x-0.5"
            }`}
          />
        </span>
      </button>
      <p className="mt-2 text-[10.5px] leading-relaxed text-(--dlg-text-muted)">
        两个开关都按会话保存；关闭虚拟生命会同时收回电脑感知权限。
      </p>
    </div>
  );
}
