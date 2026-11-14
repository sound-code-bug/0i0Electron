import { useEffect, useState } from "react";
import { ImageIcon, Loader2, X } from "lucide-react";

import { LABEL, type SceneItem } from "@/stores/scenesStore";
import { skillCategoryLabel } from "@/services/capability-label";
import { attachUrl } from "@/utils/attach";

const GENDER_LABEL: Record<string, string> = {
  male: "男",
  female: "女",
  other: "其他",
};

function statusMeta(item: SceneItem): { label: string; className: string } {
  if (item.auditStatus === -2) {
    return {
      label: "未提交",
      className: "bg-(--color-surface-muted) text-(--color-text-secondary)",
    };
  }
  if (item.auditStatus === 1) {
    return { label: "已通过", className: "bg-emerald-500/15 text-emerald-600" };
  }
  if (item.auditStatus === -1) {
    return { label: "已拒绝", className: "bg-red-500/15 text-red-500" };
  }

  return { label: "审核中", className: "bg-amber-500/15 text-amber-600" };
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[68px_1fr] gap-3 text-[12.5px] leading-relaxed">
      <span className="text-(--color-text-secondary)">{label}</span>
      <div className="min-w-0 whitespace-pre-wrap text-(--color-text-primary)">
        {children}
      </div>
    </div>
  );
}

function Tags({ items }: { items?: string[] }) {
  if (!items || items.length === 0) {
    return <span className="text-(--color-text-secondary)">暂无</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((tag) => (
        <span
          key={tag}
          className="rounded-full bg-(--color-surface-muted) px-2 py-0.5 text-[11px] text-(--color-text-secondary)"
        >
          {tag}
        </span>
      ))}
    </div>
  );
}

export default function SceneDetailModal({
  item,
  onClose,
  onStartChat,
  onSubmit,
  onCancel,
  submitting = false,
}: {
  item: SceneItem | null;
  onClose: () => void;
  onStartChat: (item: SceneItem) => void;
  onSubmit?: (item: SceneItem) => void;
  onCancel?: (item: SceneItem) => void;
  submitting?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const isSkill = item.category === 3;
  const isRole = item.category === 1;
  const isPlot = item.category === 2;
  const image = item.image || item.cover || item.avatar;
  const gender = GENDER_LABEL[item.gender ?? ""] ?? "未设置";
  const status = statusMeta(item);
  const isAgentSkill = isSkill && item.skillOrigin === "agent";
  // 已通过（含 Agent 免审核）不再展示状态
  const showStatus = item.auditStatus !== 1 && item.auditStatus !== undefined;
  const canSubmit =
    !isAgentSkill &&
    (item.auditStatus === -2 || item.auditStatus === -1);
  const canCancel = !isAgentSkill && item.auditStatus === 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        className={`relative flex h-[min(660px,88vh)] w-full overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-primary) shadow-2xl ${
          isSkill ? "max-w-[620px]" : "max-w-[1040px]"
        }`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {!isSkill && (
          <div className="relative hidden w-1/2 shrink-0 bg-(--color-surface-muted) sm:block">
            {image && !imageFailed ? (
              <img
                src={image}
                alt={item.name}
                className="h-full w-full object-cover"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <ImageIcon className="size-10 text-(--color-text-secondary)/50" />
              </div>
            )}
          </div>
        )}

        <div
          className={`flex min-w-0 flex-col ${isSkill ? "w-full" : "w-full sm:w-1/2"}`}
        >
          <header className="flex items-start justify-between gap-3 border-b border-(--color-border) px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-[17px] font-semibold text-(--color-text-primary)">
                  {item.name}
                </h2>
                <span className="rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10.5px] text-(--color-text-secondary)">
                  {LABEL[item.category]}
                </span>
                {isSkill && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-medium ${
                      item.skillOrigin === "agent"
                        ? "bg-blue-500/15 text-blue-500"
                        : "bg-emerald-500/15 text-emerald-600"
                    }`}
                  >
                    {item.skillOrigin === "agent" ? "Agent 创建" : "我创建"}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {showStatus && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${status.className}`}
                  >
                    {status.label}
                  </span>
                )}
                <span className="text-[10.5px] text-(--color-text-secondary)">
                  已使用 {item.useCount ?? 0} 次
                </span>
              </div>
              {item.auditStatus === -1 && item.auditReason ? (
                <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-red-500/90">
                  驳回原因：{item.auditReason}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              <X className="size-4" />
            </button>
          </header>

          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {isRole && (
              <>
                <Row label="性别">{gender}</Row>
                <Row label="标签">
                  <Tags items={item.tags} />
                </Row>
                <Row label="描述">{item.description || "暂无"}</Row>
                <Row label="身份">{item.identity || "暂无"}</Row>
                <Row label="性格">{item.personality || "暂无"}</Row>
                <Row label="开场白">
                  {item.openingLines?.length
                    ? item.openingLines.join("\n")
                    : "暂无"}
                </Row>
              </>
            )}

            {isPlot && (
              <>
                <Row label="标签">
                  <Tags items={item.tags} />
                </Row>
                <Row label="描述">{item.description || "暂无"}</Row>
                <Row label="世界观">{item.storySetting || "暂无"}</Row>
                <Row label="用户设定">{item.userSetting || "暂无"}</Row>
                <Row label="旁白">
                  {item.narration || "暂无"}
                </Row>
                <Row label="参与角色">
                  {item.participantAgents?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {item.participantAgents.map((agent) => (
                        <span
                          key={agent.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-(--color-surface-muted) py-0.5 pl-0.5 pr-2 text-[11px]"
                        >
                          {agent.avatar ? (
                            <img
                              src={attachUrl(agent.avatar)}
                              alt=""
                              className="size-5 rounded-full object-cover"
                            />
                          ) : (
                            <span className="flex size-5 items-center justify-center rounded-full bg-(--color-bg-primary) text-[9px] text-(--color-text-secondary)">
                              {agent.name.slice(0, 1)}
                            </span>
                          )}
                          <span className="text-(--color-text-primary)">
                            {agent.name}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : item.participantAgentIds?.length ? (
                    `${item.participantAgentIds.length} 个`
                  ) : (
                    "暂无"
                  )}
                </Row>
              </>
            )}

            {isSkill && (
              <>
                <Row label="分类">{skillCategoryLabel(item.skillCategory)}</Row>
                <Row label="版本">{item.version || "v1.0"}</Row>
                <Row label="触发词">
                  <Tags items={item.triggers} />
                </Row>
                <Row label="描述">{item.description || "暂无"}</Row>
                <Row label="技能说明">
                  <span className="text-[12px] leading-relaxed">
                    {item.prompt || "暂无"}
                  </span>
                </Row>
              </>
            )}
          </div>

          <footer className="flex items-center justify-end gap-2 border-t border-(--color-border) px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg border border-(--color-border) px-4 text-[12px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              退出
            </button>
            {canCancel && (
              <button
                type="button"
                onClick={() => onCancel?.(item)}
                disabled={submitting}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-(--color-border) px-4 text-[12px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && <Loader2 className="size-3.5 animate-spin" />}
                取消审核
              </button>
            )}
            {canSubmit && (
              <button
                type="button"
                onClick={() => onSubmit?.(item)}
                disabled={submitting}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-4 text-[12px] font-medium text-(--color-accent-text) transition-colors hover:bg-(--color-accent)/15 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && <Loader2 className="size-3.5 animate-spin" />}
                提交审核
              </button>
            )}
            {!isSkill && (
              <button
                type="button"
                onClick={() => onStartChat(item)}
                className="h-8 rounded-lg bg-(--color-accent-strong) px-4 text-[12px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90"
              >
                开始对话
              </button>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
}
