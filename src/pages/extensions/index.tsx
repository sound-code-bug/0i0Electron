import { useCallback, useEffect, useState } from "react";
import {
  getExtensions,
  getMyCreatedExtensions,
  type Skill,
} from "@/services/api/client-characters";
import { SkillsView } from "@/pages/characters/skill";
import { LOCAL_FEATURED_SKILLS } from "@/services/local-featured-skills";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";

/* ───────── 骨架屏 ───────── */

/** 左栏分类导航骨架 */
function NavSkeleton() {
  return (
    <div className="flex flex-col gap-1.5">
      {[64, 52, 60, 44, 58, 48, 40].map((width, index) => (
        <div
          key={index}
          className="flex h-8 items-center justify-between rounded-lg px-2.5"
        >
          <span
            className="h-3 animate-pulse rounded bg-(--color-border)"
            style={{ width }}
          />
          <span className="h-2.5 w-4 animate-pulse rounded bg-(--color-border)/50" />
        </div>
      ))}
    </div>
  );
}

/** 扩展卡片骨架：图标 + 名称 + 简介 + 底栏 */
function CardSkeleton() {
  return (
    <div
      className="flex h-full flex-col rounded-2xl bg-(--color-bg-secondary) p-5 ring-1 ring-(--color-border)/70"
      aria-hidden="true"
    >
      <div className="flex items-start gap-3">
        <span className="size-12 shrink-0 animate-pulse rounded-2xl bg-(--color-surface-muted)" />
        <div className="min-w-0 flex-1 space-y-2 pt-0.5">
          <div className="h-3.5 w-3/5 animate-pulse rounded bg-(--color-border)" />
          <div className="h-2.5 w-2/5 animate-pulse rounded bg-(--color-border)/60" />
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <div className="h-3 w-full animate-pulse rounded bg-(--color-border)/40" />
        <div className="h-3 w-4/5 animate-pulse rounded bg-(--color-border)/40" />
      </div>

      <div className="mt-auto flex items-center justify-between pt-4">
        <span className="h-3 w-16 animate-pulse rounded bg-(--color-border)/50" />
        <span className="h-7 w-[60px] animate-pulse rounded-full bg-(--color-surface-muted)" />
      </div>
    </div>
  );
}

/** 完整骨架屏：左分类目录 + 右侧页头 / 精选 / 工具条 / 网格 */
function ExtensionsSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-6 lg:grid-cols-[204px_minmax(0,1fr)] lg:gap-6"
      aria-busy="true"
      aria-label="加载中"
    >
      {/* 左：分类目录 */}
      <aside className="hidden lg:block">
        <div className="mb-3 h-2.5 w-8 animate-pulse rounded bg-(--color-border)/60" />
        <NavSkeleton />
      </aside>

      {/* 右：内容 */}
      <div className="min-w-0 space-y-5">
        {/* 页头 */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2.5">
            <div className="h-8 w-36 animate-pulse rounded-lg bg-(--color-border)" />
            <div className="h-3.5 w-72 max-w-full animate-pulse rounded bg-(--color-border)/50" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="h-[34px] w-[188px] animate-pulse rounded-full bg-(--color-surface-raised)" />
            <div className="h-[34px] w-[88px] animate-pulse rounded-full bg-(--color-surface-raised)" />
            <div className="h-[34px] w-[84px] animate-pulse rounded-full bg-(--color-border)/40" />
          </div>
        </div>

        {/* 类型切换 + 排序 */}
        <div className="flex flex-wrap items-center gap-3 border-b border-(--color-border) pb-3">
          <div className="h-9 w-[176px] animate-pulse rounded-full bg-(--color-surface-raised)" />
          <div className="h-3 w-10 animate-pulse rounded bg-(--color-border)/50" />
          <div className="ml-auto flex items-center gap-1">
            {[32, 32, 32].map((width, index) => (
              <div
                key={index}
                className="h-7 animate-pulse rounded-md bg-(--color-border)/30"
                style={{ width }}
              />
            ))}
          </div>
        </div>

        {/* 卡片网格 */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(264px,1fr))] gap-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <CardSkeleton key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────── 页面 ───────── */

export default function ExtensionsPage() {
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const [extensions, setExtensions] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      // 公开页：未登录只发公开目录请求，不发「我创建的」。
      const [publicResponse, mineResponse] = await Promise.all([
        getExtensions(),
        isLoggedIn ? getMyCreatedExtensions().catch(() => null) : null,
      ]);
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
      // 本地精选技能标注来源 source=featured；与后端 ID/名称冲突时以后端为准去重。
      const backend = [...merged.values()];
      const backendIds = new Set(backend.map((i) => i.id));
      const backendNames = new Set(backend.map((i) => i.name));
      const local = LOCAL_FEATURED_SKILLS.filter(
        (i) => !backendIds.has(i.id) && !backendNames.has(i.name),
      );
      setExtensions([...local, ...backend]);
    } catch (error) {
      setLoadError(
        error instanceof Error && error.message
          ? error.message
          : "扩展目录加载失败，请检查网络后重试",
      );
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:p-8">
        {loading ? (
          <ExtensionsSkeleton />
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-(--color-border) bg-(--color-bg-secondary)/60 px-6 py-16 text-center" role="alert">
            <p className="text-[14px] font-semibold text-(--color-text-primary)">扩展目录没有加载出来</p>
            <p className="mt-1 max-w-[48ch] text-[12px] leading-5 text-(--color-text-secondary)">{loadError}</p>
            <button type="button" onClick={() => void load()} className="mt-4 inline-flex h-8 cursor-pointer items-center rounded-full bg-(--color-accent-strong) px-4 text-[12.5px] font-medium text-(--color-accent-fg)">
              重新加载
            </button>
          </div>
        ) : (
          <SkillsView skills={extensions} />
        )}
      </div>
    </div>
  );
}
