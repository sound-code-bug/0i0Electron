import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Bot,
  Braces,
  Check,
  CircleAlert,
  Code2,
  Database,
  Download,
  FileText,
  Globe2,
  Image as ImageIcon,
  LoaderCircle,
  Pencil,
  Power,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Tags,
  Terminal,
  Trash2,
  Users,
  Wrench,
} from "lucide-react";
import {
  extensionCategoryLabel,
  extensionTypeLabel,
} from "@/services/capability-label";
import {
  formatCount,
  skillCallName,
  skillLabel,
} from "@/services/skill-catalog";
import { skillIconUrl } from "@/services/skill-icon";
import { attachUrl } from "@/utils/attach";
import type { CatalogExtension } from "./extension-model";

type CardActionMode = "catalog" | "installed" | "preview";

interface ExtensionCardProps {
  extension: CatalogExtension;
  installed?: boolean;
  enabled?: boolean;
  stateReady?: boolean;
  busy?: boolean;
  actionMode?: CardActionMode;
  index?: number;
  onAction?: () => void;
  onEdit?: () => void;
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  text: FileText,
  code: Code2,
  data: Database,
  image: ImageIcon,
  search: Search,
  system: Terminal,
  knowledge: Braces,
  reasoning: Bot,
  web: Globe2,
  desktop: Terminal,
  content: FileText,
  communication: Users,
  automation: Power,
  media: ImageIcon,
};

function cardActionLabel(
  mode: CardActionMode,
  installed: boolean,
  enabled: boolean,
) {
  if (mode === "preview") return "安装";
  if (mode === "installed") {
    return installed ? "卸载" : "安装";
  }
  if (installed && !enabled) return "启用";
  if (installed) return "卸载";
  return "安装";
}

export function ExtensionCard({
  extension,
  installed = false,
  enabled = false,
  stateReady = true,
  busy = false,
  actionMode = "catalog",
  index = 0,
  onAction,
  onEdit,
}: ExtensionCardProps) {
  const isTool = extension.extension_type === "tool";
  const iconPath = skillIconUrl(extension);
  const tags = (extension.tags ?? []).filter((tag) => Boolean(tag?.trim()));
  const description =
    extension.description?.trim() ||
    extension.remark?.trim() ||
    "这个扩展还没有填写描述。";
  const version = extension.version?.replace(/^v/i, "") || "1.0.0";
  const callName = skillCallName(extension);
  const official =
    extension.source === "builtin" || extension.source === "official";
  const rating = Number(extension.rating ?? 0);
  const CategoryIcon =
    CATEGORY_ICONS[extension.category?.toLowerCase() ?? ""] ??
    (isTool ? Wrench : Sparkles);
  const actionLabel = cardActionLabel(actionMode, installed, enabled);
  const destructive =
    actionMode !== "preview" &&
    ((actionMode === "installed" && installed) ||
      (actionMode === "catalog" && installed && enabled));

  return (
    <article
      className={`ext-card ${isTool ? "is-tool" : "is-skill"} ${
        installed && enabled ? "is-active" : ""
      }`}
      style={{ "--card-order": index } as React.CSSProperties}
      aria-busy={busy}
    >
      <div className="ext-card__top">
        <span className="ext-card__icon" aria-hidden="true">
          {iconPath ? (
            <img src={attachUrl(iconPath)} alt="" loading="lazy" />
          ) : (
            <CategoryIcon strokeWidth={1.8} />
          )}
        </span>

        <div className="ext-card__identity">
          <div className="ext-card__name-row">
            <h3>{skillLabel(extension)}</h3>
            {official && (
              <BadgeCheck
                className="ext-card__verified"
                aria-label="官方扩展"
              />
            )}
          </div>
          <p className="ext-card__call-name">{callName}</p>
        </div>

        {actionMode !== "preview" && (
          <span
            className={`ext-card__state ${
              installed && enabled
                ? "is-enabled"
                : installed
                  ? "is-disabled"
                  : "is-available"
            }`}
          >
            <span aria-hidden="true" />
            {installed
              ? enabled
                ? "使用中"
                : "已停用"
              : "可安装"}
          </span>
        )}
      </div>

      <div className="ext-card__meta">
        <span className="ext-card__type">
          {isTool ? <Wrench /> : <Sparkles />}
          {extensionTypeLabel(extension.extension_type)}
        </span>
        <span className="ext-card__dot" aria-hidden="true" />
        <span className="ext-card__category">
          <CategoryIcon />
          {extensionCategoryLabel(
            extension.extension_type,
            extension.category,
          )}
        </span>
        <span className="ext-card__dot" aria-hidden="true" />
        <span className="ext-card__version">v{version}</span>
      </div>

      <p className="ext-card__description">{description}</p>

      <div className="ext-card__tags" aria-label="触发词与标签">
        {tags.slice(0, 3).map((tag) => (
          <span key={tag}>
            <Tags aria-hidden="true" />
            {tag}
          </span>
        ))}
        {tags.length > 3 && <span>+{tags.length - 3}</span>}
        {tags.length === 0 && <span className="is-muted">暂无触发词</span>}
      </div>

      <div className="ext-card__facts">
        <span title="安装人数">
          <Users aria-hidden="true" />
          <b>{formatCount(extension.installed_count ?? 0)}</b>
          安装
        </span>
        <span title="扩展评分">
          <Star aria-hidden="true" />
          <b>{rating > 0 ? rating.toFixed(1) : "—"}</b>
        </span>
        <span className="ext-card__provider">
          {official
            ? "0i0 官方"
            : extension.owner
              ? `由 ${extension.owner} 提供`
              : "社区扩展"}
        </span>
      </div>

      <div className="ext-card__footer">
        {actionMode === "installed" && isTool ? (
          <span className="ext-card__manage-label">
            <Power aria-hidden="true" />
            工具停用将解除安装
          </span>
        ) : actionMode === "installed" ? (
          <div className="ext-card__switch-group">
            <span>
              <Power aria-hidden="true" />
              {enabled ? "已启用" : "已停用"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={enabled ? "停用该扩展" : "启用该扩展"}
              aria-busy={busy}
              disabled={busy}
              className="ext-switch"
              onClick={onAction}
            >
              <span />
            </button>
          </div>
        ) : actionMode === "preview" ? (
          <span className="ext-card__manage-label">
            <Check aria-hidden="true" />
            保存后进入我的创作
          </span>
        ) : (
          <span className="ext-card__state-hint">
            {installed && enabled ? "已加入当前工作台" : "可随时安装或移除"}
          </span>
        )}

        <div className="ext-card__actions">
          {onEdit && actionMode !== "preview" && (
            <button
              type="button"
              className="ext-button ext-button--quiet"
              onClick={onEdit}
              title="编辑这个扩展"
            >
              <Pencil aria-hidden="true" />
              编辑
            </button>
          )}

          {actionMode !== "preview" && (
            <button
              type="button"
              className={`ext-button ${
                destructive
                  ? "ext-button--danger"
                  : installed && enabled
                    ? "ext-button--quiet"
                    : "ext-button--primary"
              }`}
              disabled={busy || !stateReady}
              aria-busy={busy}
              onClick={onAction}
              title={stateReady ? undefined : "正在读取安装状态"}
            >
              {busy ? (
                <LoaderCircle className="ext-spin" aria-hidden="true" />
              ) : destructive ? (
                <Trash2 aria-hidden="true" />
              ) : installed && enabled ? (
                <RefreshCw aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {!stateReady ? "读取状态" : actionLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function ExtensionCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <div
      className="ext-card ext-card--skeleton"
      style={{ "--card-order": index } as React.CSSProperties}
      aria-hidden="true"
    >
      <div className="ext-card__top">
        <span className="ext-card__icon ext-skeleton-block" />
        <div className="ext-card__identity">
          <span className="ext-skeleton-line ext-skeleton-line--title" />
          <span className="ext-skeleton-line ext-skeleton-line--name" />
        </div>
        <span className="ext-skeleton-pill" />
      </div>
      <div className="ext-skeleton-line ext-skeleton-line--meta" />
      <span className="ext-skeleton-line ext-skeleton-line--copy" />
      <span className="ext-skeleton-line ext-skeleton-line--copy short" />
      <div className="ext-skeleton-tags">
        <span />
        <span />
      </div>
      <div className="ext-card__footer">
        <span className="ext-skeleton-line ext-skeleton-line--hint" />
        <span className="ext-skeleton-pill" />
      </div>
    </div>
  );
}

export function ExtensionErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="ext-state ext-state--error" role="alert">
      <span className="ext-state__icon" aria-hidden="true">
        <CircleAlert />
      </span>
      <h2>扩展目录没有加载出来</h2>
      <p>{message}</p>
      <button
        type="button"
        className="ext-button ext-button--primary"
        onClick={onRetry}
      >
        <RefreshCw aria-hidden="true" />
        重新加载
      </button>
    </div>
  );
}

export function ExtensionEmptyState({
  filtered,
  onCreate,
  onClear,
}: {
  filtered: boolean;
  onCreate: () => void;
  onClear: () => void;
}) {
  return (
    <div className="ext-state">
      <span className="ext-state__icon" aria-hidden="true">
        {filtered ? <Search /> : <Sparkles />}
      </span>
      <h2>{filtered ? "没有匹配的扩展" : "还没有可用的扩展"}</h2>
      <p>
        {filtered
          ? "换一个关键词或类型，再看看当前目录。"
          : "创建一个本地技能扩展，或稍后刷新目录。"}
      </p>
      <button
        type="button"
        className="ext-button ext-button--primary"
        onClick={filtered ? onClear : onCreate}
      >
        {filtered ? <RefreshCw /> : <Sparkles />}
        {filtered ? "清除筛选" : "创建扩展"}
      </button>
    </div>
  );
}
