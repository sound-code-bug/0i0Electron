import { SkillCard } from "@/pages/characters/skill";
import type { CatalogExtension } from "./extension-model";

/**
 * 统一卡片：实现只保留 characters/skill.tsx 的 SkillCard 一套，
 * 这里仅做 props 适配，避免两套卡片状态口径不一致。
 */
export function ExtensionCard({
  extension,
  installed = false,
  enabled = false,
  busy = false,
  actionMode = "catalog",
  onAction,
  onEdit,
}: {
  extension: CatalogExtension;
  installed?: boolean;
  enabled?: boolean;
  stateReady?: boolean;
  busy?: boolean;
  actionMode?: "catalog" | "installed" | "preview";
  index?: number;
  onAction?: () => void;
  onEdit?: () => void;
}) {
  return (
    <SkillCard
      skill={extension}
      installed={installed}
      enabled={enabled}
      busy={busy}
      mode={actionMode === "installed" ? "installed" : "catalog"}
      onToggleInstall={onAction}
      onToggleEnabled={onAction}
      onEdit={onEdit}
    />
  );
}

export function ExtensionCardSkeleton() {
  return <div className="h-[212px] animate-pulse rounded-xl border border-(--color-border)/60 bg-(--color-bg-secondary)" aria-hidden="true" />;
}

export function ExtensionErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-14 text-center">
      <h2 className="text-[14px] font-semibold">扩展目录没有加载出来</h2>
      <p className="mt-1 text-[12px] text-(--color-text-secondary)">{message}</p>
      <button type="button" onClick={onRetry} className="mt-4 h-9 cursor-pointer rounded-lg bg-(--color-accent-strong) px-4 text-[13px] font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover)">重新加载</button>
    </div>
  );
}

export function ExtensionEmptyState({ filtered, onCreate, onClear }: { filtered: boolean; onCreate: () => void; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <h2 className="text-[14px] font-semibold">{filtered ? "没有匹配的扩展" : "还没有可用的扩展"}</h2>
      <button type="button" onClick={filtered ? onClear : onCreate} className="mt-4 h-9 cursor-pointer rounded-lg border border-(--color-border)/70 px-4 text-[13px] font-medium transition-colors hover:border-(--color-accent)/40">
        {filtered ? "清除筛选" : "创建扩展"}
      </button>
    </div>
  );
}
