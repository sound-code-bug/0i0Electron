import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CircleAlert,
  PackageCheck,
  Plus,
  RefreshCw,
} from "lucide-react";
import { message } from "@/components/ui/message";
import { RequireLogin } from "@/components/AuthGuard";
import { LoginRequiredState } from "@/components/ui/empty-state";
import {
  extensionErrorMessage,
  extensionKey,
  loadInstalledExtensions,
  setExtensionInstalled,
  setSkillEnabled,
  type InstalledExtension,
} from "@/pages/extensions/components/extension-model";
import { SkillCard } from "@/pages/characters/skill";

type Filter = "all" | "on" | "off";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "on", label: "启用中" },
  { key: "off", label: "已停用" },
];

function InstalledSkillsContent() {
  const navigate = useNavigate();
  const [installedExtensions, setInstalledExtensions] = useState<
    InstalledExtension[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [loadError, setLoadError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setWarnings([]);
    try {
      const result = await loadInstalledExtensions();
      setInstalledExtensions(result.items);
      setWarnings(result.errors);
      if (!result.skillStateReady && !result.toolStateReady) {
        setLoadError(
          result.errors.join("；") || "已安装扩展暂时没有加载出来",
        );
      }
    } catch (error) {
      setInstalledExtensions([]);
      setLoadError(extensionErrorMessage(error, "已安装扩展加载失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleEnabled = async (extension: InstalledExtension) => {
    const key = extensionKey(extension);
    const enabled = !extension.enabled;
    setBusyKey(key);
    try {
      if (extension.extension_type === "tool") {
        const result = await setExtensionInstalled(extension, enabled);
        setInstalledExtensions((current) =>
          current.map((item) =>
            extensionKey(item) === key
              ? { ...item, enabled: result.enabled }
              : item,
          ),
        );
        message.success(enabled ? "工具扩展已启用" : "工具扩展已停用");
        return;
      }

      const result = await setSkillEnabled(extension.id, enabled);
      setInstalledExtensions((current) =>
        current.map((item) =>
          extensionKey(item) === key
            ? { ...item, enabled: result.enabled }
            : item,
        ),
      );
      if (result.localSaveError) {
        message.warning(
          `服务器状态已更新，但本地技能目录同步失败：${result.localSaveError}`,
        );
      } else {
        message.success(enabled ? "技能已启用" : "技能已停用");
      }
    } catch (error) {
      message.error(extensionErrorMessage(error, "扩展状态更新失败"));
    } finally {
      setBusyKey("");
    }
  };

  const counts = useMemo(
    () => ({
      all: installedExtensions.length,
      on: installedExtensions.filter((extension) => extension.enabled).length,
      off: installedExtensions.filter((extension) => !extension.enabled)
        .length,
    }),
    [installedExtensions],
  );

  const visible = useMemo(
    () =>
      installedExtensions.filter((extension) => {
        if (filter === "on") return extension.enabled;
        if (filter === "off") return !extension.enabled;
        return true;
      }),
    [installedExtensions, filter],
  );

  return (
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto w-full max-w-[1440px] p-4 pb-16 sm:p-6 lg:p-8">
        <header className="relative mb-5 overflow-hidden rounded-3xl bg-(--color-bg-secondary) px-5 py-5 ring-1 ring-(--color-border)/70 sm:px-6">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_13%,transparent),transparent_62%)]" />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-(--color-accent)/10 px-2.5 py-1 text-[11px] font-semibold text-(--color-accent-text)">
              <PackageCheck className="size-3" />
              已安装 {counts.all} 个
            </p>
            <h1 className="m-0 mt-2.5 text-[26px] leading-tight font-bold tracking-tight md:text-[30px]">
              我安装的
            </h1>
            <p className="mt-1 max-w-[62ch] text-[13px] leading-6 text-(--color-text-secondary)">
              已经装进工作台的技能与工具，可以随时停用或卸下；停用后仍保留在本地技能目录。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/extensions")}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-bg-secondary) px-4 text-[13px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
            >
              <ArrowLeft className="size-4" />
              返回扩展中心
            </button>
            <button
              type="button"
              onClick={() => navigate("/extensions/create")}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] px-4 text-[13px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)]"
            >
              <Plus className="size-4" />
              创建扩展
            </button>
          </div>
          </div>
        </header>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="安装状态"
            className="inline-flex w-fit items-center gap-1 rounded-full border border-(--color-border) bg-(--color-surface-muted)/60 p-1"
          >
            {FILTERS.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.key)}
                  className={
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] whitespace-nowrap transition-colors " +
                    (active
                      ? "bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-[0_1px_2px_rgba(16,24,40,0.08)]"
                      : "text-(--color-text-secondary) hover:text-(--color-text-primary)")
                  }
                >
                  {item.label}
                  <span
                    className={
                      "tabular-nums " +
                      (active
                        ? "text-(--color-accent-text)"
                        : "text-(--color-text-secondary)")
                    }
                  >
                    {counts[item.key]}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="m-0 inline-flex items-center gap-1.5 text-[12px] text-(--color-text-secondary)">
            <PackageCheck className="size-3.5" />
            启用中 {counts.on} · 已停用 {counts.off}
          </p>
        </div>

        {warnings.length > 0 && installedExtensions.length > 0 && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-[12px] leading-5 text-amber-700 dark:text-amber-300"
          >
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{warnings.join("；")}</span>
          </div>
        )}

        {loading ? (
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3"
            aria-busy="true"
            aria-label="加载中"
          >
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col rounded-xl bg-(--color-bg-secondary) p-3.5 ring-1 ring-(--color-border)/70"
                aria-hidden="true"
              >
                {/* 图标 + 标题 */}
                <div className="flex items-start gap-3.5">
                  <span className="size-10 shrink-0 animate-pulse rounded-xl bg-(--color-surface-muted)" />
                  <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                    <div className="h-4 w-3/5 animate-pulse rounded bg-(--color-border)" />
                    <div className="h-3 w-2/5 animate-pulse rounded bg-(--color-border)/60" />
                  </div>
                </div>
                {/* 描述 */}
                <div className="mt-3 space-y-1.5">
                  <div className="h-3 w-full animate-pulse rounded bg-(--color-border)/40" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-(--color-border)/30" />
                </div>
                {/* 标签 */}
                <div className="mt-3 flex items-center gap-1.5">
                  <span className="h-5 w-12 animate-pulse rounded-md bg-(--color-surface-muted)" />
                  <span className="h-5 w-10 animate-pulse rounded-md bg-(--color-surface-muted)" />
                </div>
                {/* 底栏 */}
                <div className="mt-auto flex items-center justify-between pt-4">
                  <div className="h-3 w-20 animate-pulse rounded bg-(--color-border)/40" />
                  <div className="h-5 w-9 animate-pulse rounded-full bg-(--color-surface-muted)" />
                </div>
              </div>
            ))}
          </div>
        ) : loadError && installedExtensions.length === 0 ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-(--color-border) bg-(--color-bg-secondary) px-6 py-16 text-center"
          >
            <span className="grid size-12 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400">
              <CircleAlert className="size-5" />
            </span>
            <p className="mt-4 text-[14px] font-semibold text-(--color-text-primary)">
              已安装扩展没有加载出来
            </p>
            <p className="mt-1.5 max-w-[48ch] text-[12.5px] leading-6 text-(--color-text-secondary)">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-5 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] px-4 text-[12.5px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)]"
            >
              <RefreshCw className="size-3.5" />
              重新加载
            </button>
          </div>
        ) : visible.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3">
            {visible.map((extension) => {
              const key = extensionKey(extension);
              return (
              <SkillCard
                key={key}
                mode="installed"
                installed
                enabled={extension.enabled}
                busy={busyKey === key}
                skill={extension}
                onToggleEnabled={() => void toggleEnabled(extension)}
              />
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-(--color-border) bg-(--color-bg-secondary) px-6 py-16 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-(--color-accent)/10 text-(--color-accent-text)">
              <PackageCheck className="size-5" />
            </span>
            <p className="mt-4 text-[14px] font-semibold text-(--color-text-primary)">
              {filter === "all" ? "还没有安装任何扩展" : "没有符合这个状态的扩展"}
            </p>
            <p className="mt-1.5 max-w-[42ch] text-[12.5px] leading-6 text-(--color-text-secondary)">
              {filter === "all"
                ? "去扩展中心看看，安装后会出现在这里。"
                : "切换到「全部」看看其它扩展。"}
            </p>
            <button
              type="button"
              onClick={() => navigate("/extensions")}
              className="mt-5 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--color-accent-strong)_78%,#14532d)] px-4 text-[12.5px] font-semibold text-(--color-accent-fg) transition-colors hover:bg-[color-mix(in_srgb,var(--color-accent-strong)_88%,#14532d)]"
            >
              前往扩展中心
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 页面层登录守卫：未登录保留页头框架（「我安装的」标题/说明 +
 * 返回扩展中心，无已安装计数/筛选/创建按钮），内容区统一未登录卡片；
 * 列表组件不挂载，不请求已安装扩展。
 */
export default function InstalledSkills() {
  const navigate = useNavigate();
  return (
    <RequireLogin
      fallback={
    <div className="min-h-full bg-(--color-bg-primary) text-(--color-text-primary)">
      <div className="mx-auto w-full max-w-[1440px] p-4 pb-16 sm:p-6 lg:p-8">
        <header className="relative mb-5 overflow-hidden rounded-3xl bg-(--color-bg-secondary) px-5 py-5 ring-1 ring-(--color-border)/70 sm:px-6">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-accent)_13%,transparent),transparent_62%)]" />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <h1 className="m-0 text-[26px] leading-tight font-bold tracking-tight md:text-[30px]">
                我安装的
              </h1>
              <p className="mt-1 max-w-[62ch] text-[13px] leading-6 text-(--color-text-secondary)">
                已经装进工作台的技能与工具，可以随时停用或卸下；停用后仍保留在本地技能目录。
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/extensions")}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-(--color-border) bg-(--color-bg-secondary) px-4 text-[13px] font-medium text-(--color-text-primary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-accent-text)"
            >
              <ArrowLeft className="size-4" />
              返回扩展中心
            </button>
          </div>
        </header>
        <LoginRequiredState />
      </div>
    </div>
      }
    >
      <InstalledSkillsContent />
    </RequireLogin>
  );
}
