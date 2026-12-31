import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  LoaderCircle,
  PanelLeftClose,
  Plus,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState, LoginRequiredState } from "@/components/ui/empty-state";
import { RowListSkeleton } from "@/components/ui/skeleton";
import { selectIsLoggedIn, useAuthStore } from "@/stores/authStore";
import type { DialogueConversation } from "../data";
import { filterConversations } from "../utils/search";
import ConversationItem from "./ConversationItem";
import ConversationContextMenu from "./ConversationContextMenu";
import DialogueIconButton from "./DialogueIconButton";

interface ConversationSidebarProps {
  conversations: DialogueConversation[];
  activeId: string;
  wechatUuids: Set<string>;
  /** 已置顶会话 id：控制图钉与「置顶/取消置顶」文案 */
  pinnedIds: Set<string>;
  /** 后台仍在生成回复的会话 id。 */
  generatingIds: Set<string>;
  /** 正在等待用户选择或确认的会话 id。 */
  waitingInteractionIds: Set<string>;
  visible: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  /** 首屏加载中且还没有会话时显示骨架，不闪空状态 */
  loading?: boolean;
  onLoadMore: () => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onCollapse: () => void;
  onTogglePin: (id: string) => void;
  onStartProactive: (id: string) => void;
  onClearHistory: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function ConversationSidebar({
  conversations,
  activeId,
  wechatUuids,
  pinnedIds,
  generatingIds,
  waitingInteractionIds,
  visible,
  hasMore,
  loadingMore,
  loading = false,
  onLoadMore,
  onSelect,
  onCreate,
  onCollapse,
  onTogglePin,
  onStartProactive,
  onClearHistory,
  onDelete,
}: ConversationSidebarProps) {
  const [query, setQuery] = useState("");
  const isLoggedIn = useAuthStore(selectIsLoggedIn);
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  /** 右键菜单：记录目标会话与鼠标位置 */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );

  const filteredConversations = useMemo(
    () => filterConversations(conversations, deferredQuery),
    [conversations, deferredQuery],
  );
  const totalUnread = useMemo(
    () => conversations.reduce((sum, item) => sum + Math.max(0, item.unread), 0),
    [conversations],
  );

  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };

  // 面板收起时一并收起右键菜单，避免菜单悬在已隐藏的列表上
  useEffect(() => {
    if (!visible) setMenu(null);
  }, [visible]);

  // Ctrl/Cmd + K 聚焦搜索：面板收起时不抢按键，避免对隐藏输入框聚焦。
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible]);

  return (
    <div
      className={cn(
        "absolute inset-y-0 left-0 z-40",
        visible ? "pointer-events-auto" : "pointer-events-none",
      )}
    >
      <aside
        aria-label="会话列表"
        aria-hidden={!visible}
        className={cn(
          "dialogue-panel flex h-full w-[var(--dlg-left-w)] flex-col",
          "border-r border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl",
          "transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
          visible
            ? "visible translate-x-0 opacity-100"
            : "invisible -translate-x-full opacity-0",
        )}
      >
        <div className="shrink-0 px-3 pb-3 pt-4">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-(--dlg-text)">
                会话
              </h2>
              {isLoggedIn && !loading && (
                <span className="rounded-full border border-(--dlg-border-soft) bg-(--dlg-surface) px-1.5 py-px text-[9px] tabular-nums text-(--dlg-text-muted)">
                  {conversations.length}
                </span>
              )}
              {isLoggedIn && totalUnread > 0 && (
                <span className="rounded-full bg-(--color-accent)/12 px-1.5 py-px text-[9px] font-semibold tabular-nums text-(--color-accent)">
                  {totalUnread > 99 ? "99+" : totalUnread} 未读
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {isLoggedIn && (
                <DialogueIconButton
                  icon={Plus}
                  label="新建会话"
                  onClick={onCreate}
                  size="sm"
                />
              )}
              <DialogueIconButton
                icon={PanelLeftClose}
                label="收起会话列表"
                onClick={onCollapse}
                size="sm"
              />
            </div>
          </div>

          {isLoggedIn && (
          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--dlg-text-faint)"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") clearSearch();
              }}
              placeholder="搜索会话、角色或剧情…"
              aria-label="搜索会话"
              className={cn(
                "h-9 w-full rounded-xl border border-transparent bg-(--dlg-surface)",
                "pl-[34px] pr-12 text-[12px] text-(--dlg-text-mid) outline-none",
                "transition-[border-color,background-color,box-shadow] duration-150",
                "placeholder:text-(--dlg-text-faint)",
                "hover:bg-(--dlg-surface-strong)",
                "focus:border-(--color-accent)/40 focus:bg-(--dlg-panel) focus:ring-2 focus:ring-(--color-accent)/12",
              )}
            />
            {query ? (
              <button
                type="button"
                aria-label="清除搜索"
                title="清除搜索"
                onClick={clearSearch}
                className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                <X className="size-3.5" strokeWidth={1.8} />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-(--dlg-border-soft) bg-(--dlg-panel) px-1 py-px text-[9px] font-normal text-(--dlg-text-faint)">
                Ctrl K
              </kbd>
            )}
          </div>
          )}
        </div>

        {isLoggedIn && (
          <div className="flex shrink-0 items-center justify-between px-4 pb-1.5">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-(--dlg-text-faint)">
              {query ? "搜索结果" : "最近会话"}
            </span>
            {!loading && (
              <span className="text-[9.5px] tabular-nums text-(--dlg-text-faint)">
                {filteredConversations.length}
              </span>
            )}
          </div>
        )}

        <div
          className="dialogue-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain pb-2"
          onScroll={(event) => {
            const target = event.currentTarget;
            if (
              target.scrollHeight -
                target.scrollTop -
                target.clientHeight <
              240
            ) {
              onLoadMore();
            }
          }}
        >
          {loading && conversations.length === 0 && isLoggedIn && !query ? (
            <RowListSkeleton compact count={8} />
          ) : (
            <>
          {(isLoggedIn ? filteredConversations : []).map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === activeId}
              wechat={wechatUuids.has(conversation.id)}
              pinned={pinnedIds.has(conversation.id)}
              generating={generatingIds.has(conversation.id)}
              waitingForInteraction={waitingInteractionIds.has(conversation.id)}
              onClick={() => onSelect(conversation.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({
                  id: conversation.id,
                  x: event.clientX,
                  y: event.clientY,
                });
              }}
            />
          ))}

          {(!isLoggedIn || filteredConversations.length === 0) &&
            (!isLoggedIn ? (
              <LoginRequiredState compact />
            ) : (
              <EmptyState
                compact
                icon={SearchX}
                title={query ? "没有匹配的会话" : "还没有会话"}
                description={query ? undefined : "和角色聊起来后，会话会出现在这里"}
                actions={
                  query
                    ? [{ label: "清空搜索", onClick: clearSearch }]
                    : [{ label: "新建会话", icon: Plus, primary: true, onClick: onCreate }]
                }
              />
            ))}
            </>
          )}
          {loadingMore && (
            <div className="flex items-center justify-center gap-1.5 py-2 text-[10px] text-(--dlg-text-faint)">
              <LoaderCircle className="size-3 animate-spin" />
              加载更多会话…
            </div>
          )}
          {!loadingMore && !hasMore && conversations.length > 0 && (
            <div className="py-2 text-center text-[9.5px] text-(--dlg-text-faint)">
              已加载全部会话
            </div>
          )}
        </div>

        {menu && (
          <ConversationContextMenu
            anchor={menu}
            pinned={pinnedIds.has(menu.id)}
            onClose={() => setMenu(null)}
            onTogglePin={() => onTogglePin(menu.id)}
            onStartProactive={() => onStartProactive(menu.id)}
            onClearHistory={() => onClearHistory(menu.id)}
            onDelete={() => onDelete(menu.id)}
          />
        )}
      </aside>
    </div>
  );
}
