/**
 * 「功能配置」里的虚拟生命开关。
 *
 * 放在系统权限上面：先决定"要不要她有生活"，再决定"她能做什么"。
 */
export default function FeatureConfigPanel({
  lifeEnabled,
  onToggleLife,
}: {
  lifeEnabled: boolean;
  onToggleLife: () => void;
}) {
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
      <p className="mt-2 text-[10.5px] leading-relaxed text-(--dlg-text-muted)">
        按会话保存；不影响时间感知和基础记忆。
      </p>
    </div>
  );
}
