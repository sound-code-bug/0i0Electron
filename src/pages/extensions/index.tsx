import { useCallback, useEffect, useState } from "react";
import {
  getExtensions,
  getMyCreatedExtensions,
  type Skill,
} from "@/services/api/client-characters";
import { SkillsView } from "@/pages/characters/skill";

/* ───────── 骨架屏 ───────── */

/** 专题卡骨架：模拟分类横滑区 */
function ShelfSkeleton() {
  return (
    <div className="mb-9 flex gap-3.5 overflow-hidden">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="w-[320px] shrink-0 animate-pulse overflow-hidden rounded-2xl bg-(--color-bg-secondary) max-[640px]:w-[268px]"
        >
          {/* 顶部深色渐变区 */}
          <div className="h-[128px] rounded-t-2xl bg-(--color-surface-muted)" />
          {/* 底部列表项 */}
          <div className="space-y-2 px-3 py-3">
            <div className="h-3.5 w-3/4 rounded bg-(--color-border)" />
            <div className="h-3.5 w-1/2 rounded bg-(--color-border)" />
            <div className="h-3.5 w-2/3 rounded bg-(--color-border)" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 单张卡片骨架：模拟 CatalogCard 的头像 + 标题 + 描述 + 标签 + 底栏 */
function CardSkeleton() {
  return (
    <div
      className="flex h-full flex-col rounded-2xl bg-(--color-bg-secondary) p-4"
      aria-hidden="true"
    >
      {/* 头像 + 标题行 */}
      <div className="flex items-start gap-3.5">
        <span className="size-16 shrink-0 animate-pulse rounded-2xl bg-(--color-surface-muted)" />
        <div className="min-w-0 flex-1 space-y-2.5 pt-1">
          <div className="h-4 w-3/5 animate-pulse rounded bg-(--color-border)" />
          <div className="h-3 w-2/5 animate-pulse rounded bg-(--color-border)/60" />
        </div>
      </div>

      {/* 标签 */}
      <div className="mt-3.5 flex items-center gap-1.5">
        <span className="h-6 w-14 animate-pulse rounded-md bg-(--color-surface-muted)" />
        <span className="h-6 w-10 animate-pulse rounded-md bg-(--color-surface-muted)" />
      </div>

      {/* 底栏：使用量 + 按钮 */}
      <div className="mt-auto flex items-center justify-between pt-4">
        <div className="h-3 w-16 animate-pulse rounded bg-(--color-border)/50" />
        <div className="h-7 w-14 animate-pulse rounded-full bg-(--color-surface-muted)" />
      </div>
    </div>
  );
}

/** 完整骨架屏：顶栏 + 专题卡 + 标题排序 + 分类标签 + 卡片网格 */
function ExtensionsSkeleton() {
  return (
    <div aria-busy="true" aria-label="加载中">
      {/* 顶栏：类型导航 + 搜索 */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-7">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-5 animate-pulse rounded bg-(--color-border)"
              style={{ width: i === 0 ? 72 : i === 1 ? 60 : 72 }}
            />
          ))}
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-[248px] animate-pulse rounded-xl bg-(--color-bg-secondary)" />
          <div className="h-9 w-[108px] animate-pulse rounded-xl bg-(--color-bg-secondary)" />
        </div>
      </div>

      {/* 专题卡横滑区 */}
      <ShelfSkeleton />

      {/* 列表标题 + 排序 */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          <div className="h-5 w-10 animate-pulse rounded bg-(--color-border)" />
          <div className="h-5 w-16 animate-pulse rounded bg-(--color-border)/50" />
        </div>
        <div className="flex items-center gap-0.5 rounded-xl bg-(--color-surface-muted)/40 p-0.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-8 w-14 animate-pulse rounded-[10px] bg-(--color-border)/30"
            />
          ))}
        </div>
      </div>

      {/* 分类标签 */}
      <div className="mb-5 flex items-center gap-1 overflow-hidden">
        {[40, 48, 56, 48, 40, 56].map((w, i) => (
          <div
            key={i}
            className="h-9 shrink-0 animate-pulse rounded-lg bg-(--color-surface-muted)/60"
            style={{ width: w }}
          />
        ))}
      </div>

      {/* 卡片网格 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

/* ───────── 页面 ───────── */

export default function ExtensionsPage() {
  const [extensions, setExtensions] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [publicResponse, mineResponse] = await Promise.all([
        getExtensions(),
        getMyCreatedExtensions().catch(() => null),
      ]);
      /*
       * 扩展市场只收录「可被别人安装」的扩展。
       * 模型自建工具（category=self_built，见 tool-builder.ts）只在本机对
       * 创建者生效，是模型的临时手，不属于可分发的内容，因此合并时剔除。
       */
      /*
       * 扩展中心只展示正式可用的内容：模型自建工具（self_built）不进，
       * 自己还没提交审核的草稿也不进（草稿在「我的创作」里管理）。
       */
      const isMarketplaceItem = (item: Skill) =>
        item.category?.trim() !== "self_built" &&
        item.publish_status !== "draft";
      const merged = new Map(
        [
          ...(publicResponse.data?.data ?? []),
          ...(mineResponse?.data?.data ?? []),
        ]
          .filter(isMarketplaceItem)
          .map((item) => [
            item.extension_key || `${item.extension_type || "skill"}:${item.id}`,
            item,
          ]),
      );
      setExtensions([...merged.values()]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="relative mx-auto w-full max-w-[1320px] px-[clamp(16px,2.4vw,40px)] pt-[clamp(18px,2.4vw,28px)] pb-16">
        {loading ? <ExtensionsSkeleton /> : <SkillsView skills={extensions} />}
      </div>
    </div>
  );
}
