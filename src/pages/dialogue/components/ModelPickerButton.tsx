import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, Plus, Search } from "lucide-react";
import { message } from "@/components/ui/message";
import {
  PLATFORM_MODELS,
  PROVIDER_PRESETS,
  providerInitials,
} from "@/components/settings/model-data";
import ProviderIcon from "@/components/settings/components/ProviderIcon";
import { attachUrl } from "@/utils/attach";
import { fetchConversationMembers } from "@/services/api/client-models";
import { clearAgentCapabilitiesCache } from "@/services/api/client-chat";
import {
  useConversationModel,
  useCustomModels,
  useModelStore,
  usePlatformModels,
  useUserProviders,
  type ModelSelection,
} from "@/stores/modelStore";

interface PickerItem {
  /** 选中标识：null 表示「跟随角色默认」 */
  selection: ModelSelection | null;
  label: string;
  /** 自定义模型的图标兜底字 */
  presetId?: string;
  fallbackIcon?: string;
  /** 服务端给的模型图标地址（优先于本地品牌预设） */
  iconUrl?: string;
  /** 倍率：以每 1M 输出 2000 积分为 1 倍 */
  ratioHint?: string;
  /** 价格标签：平台模型按积分标，自建模型标「我的 Key」 */
  priceHint?: string;
}

interface PickerGroup {
  key: string;
  /** 分组标题；「跟随角色默认」那一行没有标题 */
  label?: string;
  items: PickerItem[]
}

/**
 * 模型图标：服务端给了地址就渲染图片，加载失败或没给就退回品牌预设/首字。
 * 后端图标是后台手填的地址，填错一个也不该让整行看起来像坏图。
 */
function ModelIcon({
  iconUrl,
  presetId,
  fallback,
}: {
  iconUrl?: string;
  presetId?: string;
  fallback?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = iconUrl ? attachUrl(iconUrl) : "";
  if (!src || failed) {
    return <ProviderIcon presetId={presetId} size={13} fallback={fallback} />;
  }

  return (
    <img
      src={src}
      alt=""
      className="size-4 rounded-[3px] object-cover"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * 倍率：以「每 1M 输出 tokens 2000 积分」为 1 倍。
 * 输出价没配就不显示，避免出现「×0」。
 */
function formatRatioHint(outputPrice?: number): string | undefined {
  const output = Number(outputPrice ?? 0)
  if (!Number.isFinite(output) || output <= 0) return undefined
  const ratio = Number((output / 2000).toFixed(2))
  return `×${ratio}`
}

/** 平台模型的品牌图标：先按模型标识认预设，认不出来再按供应商名认 */
function resolvePlatformPresetId(
  modelIdentifier: string,
  provider: string,
): string | undefined {
  const hit = PLATFORM_MODELS.find(
    (model) =>
      model.id === modelIdentifier ||
      model.label === modelIdentifier ||
      model.provider === provider,
  );
  if (hit) return hit.presetId;

  const lowered = provider.toLowerCase();
  if (!lowered) return undefined;
  const preset = PROVIDER_PRESETS.find(
    (item) =>
      item.name.toLowerCase() === lowered ||
      lowered.includes(item.name.toLowerCase()) ||
      item.name.toLowerCase().includes(lowered),
  );
  return preset?.id;
}

/**
 * 输入区左下角的模型选择。
 *
 * 选择只作用于当前会话：服务端按 agents.model_id 定默认模型，这里选过之后
 * 客户端在聊天请求里带上所选模型，关闭/未选择时回到角色默认。
 * 「自定义模型」直接打开设置窗口的模型面板，和设置里的入口是同一份配置。
 */
export default function ModelPickerButton({
  conversationKey,
  agentId,
  disabled,
  compact,
}: {
  conversationKey: string;
  /** 群聊成员：给了就只改这个成员，不影响同群其他人 */
  agentId?: number;
  disabled?: boolean;
  /** 紧凑模式：右侧成员卡片里用，只显示一行「模型 · 名字」 */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const providers = useUserProviders();
  const customModels = useCustomModels();
  const platformModels = usePlatformModels();
  const syncFromServer = useModelStore((state) => state.syncFromServer);
  const syncError = useModelStore((state) => state.syncError);
  const syncStatus = useModelStore((state) => state.syncStatus);
  // 群聊按成员存，避免 A 的选择套到 B 身上
  const selectionKey = agentId ? `${conversationKey}::${agentId}` : conversationKey;
  const selection = useConversationModel(selectionKey);
  const setConversationModel = useModelStore((state) => state.setConversationModel);
  const setMemberModel = useModelStore((state) => state.setMemberModel);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // 关闭后清掉搜索词，下次打开是一份完整清单
  useEffect(() => {
    if (!open) setKeyword("");
  }, [open]);

  // 挂载时先预拉清单，打开面板时已有数据，不出现先空白再填充
  useEffect(() => {
    void syncFromServer();
  }, [syncFromServer]);

  // 打开时再拉一次清单：后台加了模型或停了模型，这里要跟着变
  useEffect(() => {
    if (!open) return;
    void syncFromServer();
  }, [open, syncFromServer]);


  const choose = (next: ModelSelection | null) => {
    void (async () => {
      let payload = next
      /*
       * 1v1 会话也要能把选择记到服务端（写一条切换提示）：那边需要 agent_id。
       * 选择本身没有带，打开时从会话成员里取一次；拿不到就只留在本地，
       * 下一轮聊天依然按客户端选中的模型走。
       */
      if (payload && payload.kind !== "platform" && !payload.agentId && !agentId && conversationKey) {
        try {
          const members = await fetchConversationMembers(conversationKey)
          const resolvedAgentId = members.data?.[0]?.agent_id
          if (resolvedAgentId) payload = { ...payload, agentId: resolvedAgentId }
        } catch {
          /* 离线或没有会话：忽略 */
        }
      }

      if (agentId) {
        await setMemberModel(conversationKey, agentId, payload)
      } else {
        await setConversationModel(conversationKey, payload)
      }
      // 换了模型，旧模型的能力开关（工具/图片/思考/联网）不能继续沿用
      clearAgentCapabilitiesCache()
      setOpen(false)
    })().catch((error: unknown) => {
      // 服务端没存上就不要装作切成功了
      message.error(
        `切换失败：${error instanceof Error ? error.message : String(error)}`,
      )
    })
  };

  const openModelsSettings = () => {
    setOpen(false);
    if (window.settingsWindow) {
      void window.settingsWindow.open("models");
      return;
    }
    message.info("在「设置 · 模型」里添加自己的供应商与 Key");
  };

  /** 分组：角色默认 → 平台模型 → 每个自建供应商一组 */
  const groups = useMemo<PickerGroup[]>(() => {
    /*
     * 平台模型只认服务端清单。
     *
     * 以前拿不到就显示客户端写死的那几条示例模型，选出去模型标识对不上、
     * 请求必然失败，还看不出问题在哪。现在拿不到就是空的，让用户知道没数据。
     */
    const platformItems: PickerItem[] = platformModels.map((model) => ({
      selection: {
        kind: "platform" as const,
        id: model.modelIdentifier,
        label: model.label,
        sublabel: model.provider,
        remoteModelId: model.id,
      },
      label: model.label,
      presetId: resolvePlatformPresetId(model.modelIdentifier, model.provider),
      fallbackIcon: providerInitials(model.provider),
      iconUrl: model.icon,
      // 只显示倍率，不再把每百万 token 的积分摊在弹层里；
      // 具体扣多少积分在「积分」页看，这里只需要让人一眼分出贵贱
      ratioHint: formatRatioHint(model.outputPrice),
    }))

    const result: PickerGroup[] = [
      {
        key: "default",
        items: [{ selection: null, label: "跟随角色默认" }],
      },
      {
        key: "platform",
        label: "平台模型",
        items: platformItems,
      },
    ];

    // 清单还没取到就明说，不要拿别的数据凑数
    if (platformItems.length === 0) {
      result.push({
        key: "platform-empty",
        items: [],
      });
    }

    for (const provider of providers) {
      const presetId = provider.presetId;
      const items: PickerItem[] = provider.models.map((model) => ({
        selection: {
          kind: "own" as const,
          id: `${provider.id}::${model.name}`,
          // 有展示名就显示展示名，请求里仍然用 model.name
          label: model.displayName?.trim() || model.name,
          free: true,
          // 服务端靠这两个 id 找地址、读本机 Key
          remoteModelId: provider.modelIds?.[model.name],
          providerRemoteId: provider.remoteId,
        },
        label: model.displayName?.trim() || model.name,
        presetId,
        fallbackIcon: providerInitials(provider.name),
        priceHint: "我的 Key",
      }))
      result.push({
        key: `provider:${provider.id}`,
        // 一个供应商只有一条模型时，标题和内容是重复的，标题就省掉
        label: items.length > 1 ? provider.name : `${provider.name} 的模型`,
        items,
      })
    }

    return result;
  }, [providers, platformModels]);

  /** 自定义模型单独一组：一条记录就是一个模型 */
  const withCustomModels = useMemo<PickerGroup[]>(() => {
    if (customModels.length === 0) return groups;
    const items: PickerItem[] = customModels.map((model) => {
      const label = model.displayName || model.modelId;
      return {
        selection: {
          kind: "custom" as const,
          id: model.id,
          label,
          sublabel: "自定义模型 · 我的 Key",
          free: true,
          remoteModelId: model.remoteId,
          providerRemoteId: model.providerRemoteId,
        },
        label,
        fallbackIcon: label.slice(0, 1).toUpperCase(),
        priceHint: "我的 Key",
      };
    });
    return [...groups, { key: "custom-models", label: "自定义模型", items }];
  }, [groups, customModels]);

  const query = keyword.trim().toLowerCase();
  const visibleGroups = useMemo(
    () =>
      withCustomModels
        .map((group) => ({
          ...group,
          items: query
            ? group.items.filter((item) => item.label.toLowerCase().includes(query))
            : group.items,
        }))
        .filter((group) => group.items.length > 0),
    [withCustomModels, query],
  );

  const isActive = (target: ModelSelection | null) => {
    if (!target) return !selection;
    return selection?.id === target.id;
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="选择本会话使用的模型"
        className={
          compact
            ? "flex h-6 w-full cursor-pointer items-center gap-1 rounded-md px-1 text-[10.5px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-35"
            : "flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-35"
        }
      >
        <Cpu className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span className="max-w-[9rem] truncate">
          {compact ? `模型 · ${selection?.label ?? "角色默认"}` : selection?.label ?? "默认模型"}
        </span>
        <ChevronDown className="size-3 shrink-0" strokeWidth={2} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="选择模型"
          className="absolute bottom-9 left-0 z-50 flex w-[min(17.5rem,calc(100vw_-_2rem))] flex-col overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel-solid) shadow-xl"
        >
          <div className="p-1.5 pb-0">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-(--dlg-text-faint)"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索模型..."
                aria-label="搜索模型"
                className="h-8 w-full rounded-lg bg-(--dlg-surface) pl-7 pr-2 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint)"
              />
            </div>
          </div>

          <div className="scrollbar-none max-h-[19rem] min-h-[9rem] overflow-y-auto p-1.5">
            {visibleGroups.length === 0 && (
              <p className="px-2.5 py-4 text-center text-[11px] text-(--dlg-text-muted)">
                没有匹配的模型
              </p>
            )}

            {platformModels.length === 0 && syncStatus === "loading" && (
              <div aria-hidden="true" className="space-y-1 px-2.5 py-1">
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="h-7 animate-pulse rounded-md bg-(--dlg-surface)"
                  />
                ))}
              </div>
            )}

            {platformModels.length === 0 && syncStatus !== "loading" && (
              <p className="px-2.5 pb-1 text-[10.5px] text-(--dlg-text-faint)">
                {syncError
                  ? `平台模型清单读取失败：${syncError}`
                  : "平台模型清单还没取到，稍后重开一次"}
              </p>
            )}

            {visibleGroups.map((group) => (
              <div key={group.key}>
                {group.label && (
                  <div className="px-2.5 pb-1 pt-2 text-[10px] font-medium text-(--dlg-text-faint)">
                    {group.label}
                  </div>
                )}
                {group.items.map((item) => {
                  const active = isActive(item.selection);
                  return (
                    <button
                      key={item.selection?.id ?? "default"}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => choose(item.selection)}
                      className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-(--dlg-text) transition-colors ${
                        active ? "bg-(--color-accent)/10" : "hover:bg-(--dlg-hover)"
                      }`}
                    >
                      {item.selection && (
                        <span className="flex size-4 shrink-0 items-center justify-center text-(--dlg-text-muted)">
                          <ModelIcon
                            iconUrl={item.iconUrl}
                            presetId={item.presetId}
                            fallback={item.fallbackIcon}
                          />
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.ratioHint && (
                        <span className="shrink-0 rounded bg-(--color-accent)/10 px-1 text-[10px] font-medium text-(--color-accent)">
                          {item.ratioHint}
                        </span>
                      )}
                      {item.priceHint && (
                        <span className="shrink-0 text-[10px] text-(--dlg-text-faint)">
                          {item.priceHint}
                        </span>
                      )}
                      {active && (
                        <Check
                          className="size-3.5 shrink-0 text-(--color-accent)"
                          strokeWidth={2.4}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="border-t border-(--dlg-border) p-1">
            <button
              type="button"
              onClick={openModelsSettings}
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-(--color-accent) transition-colors hover:bg-(--color-accent)/10"
            >
              <Plus className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span className="flex-1">自定义模型</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
