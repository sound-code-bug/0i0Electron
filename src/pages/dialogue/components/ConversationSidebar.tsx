import { useDeferredValue, useMemo, useRef, useState } from "react";
import { PanelLeftClose, Plus, Search, X } from "lucide-react";
import type { DialogueConversation } from "../data";
import { filterConversations } from "../utils/search";
import ConversationItem from "./ConversationItem";
import DialogueIconButton from "./DialogueIconButton";

interface ConversationSidebarProps {
  conversations: DialogueConversation[];
  activeId: string;
  wechatUuids: Set<string>;
  visible: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onCollapse: () => void;
}

export default function ConversationSidebar({
  conversations,
  activeId,
  wechatUuids,
  visible,
  onMouseEnter,
  onMouseLeave,
  onSelect,
  onCreate,
  onCollapse,
}: ConversationSidebarProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const filteredConversations = useMemo(
    () => filterConversations(conversations, deferredQuery),
    [conversations, deferredQuery],
  );

  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };

  return (
    <div
      className={`absolute bottom-0 left-0 top-0 z-40 ${
        visible ? "pointer-events-auto" : "pointer-events-none"
      }`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="pointer-events-auto absolute bottom-0 left-0 top-20 w-3" />

      <aside
        aria-label="会话列表"
        aria-hidden={!visible}
        className={`flex h-full w-[280px] flex-col border-r border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          visible
            ? "translate-x-0 opacity-100"
            : "-translate-x-full opacity-0"
        }`}
      >
        <div className="border-b border-(--dlg-border-soft) p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-[0.2em] text-(--dlg-text-muted)">
              对话
            </span>
            <div className="flex items-center gap-1">
              <DialogueIconButton
                icon={Plus}
                label="新建会话"
                onClick={onCreate}
                size="sm"
              />
              <DialogueIconButton
                icon={PanelLeftClose}
                label="收起会话列表"
                onClick={onCollapse}
                size="sm"
              />
            </div>
          </div>

          <div className="relative">
            <DialogueIconButton
              icon={Search}
              label="聚焦搜索框"
              onClick={() => searchRef.current?.focus()}
              size="sm"
              className="absolute left-1 top-1/2 -translate-y-1/2"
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
              className="h-9 w-full rounded-lg border border-(--dlg-border-soft) bg-(--dlg-surface) pl-9 pr-9 text-xs text-(--dlg-text-mid) outline-none transition placeholder:text-(--dlg-text-faint) focus:border-(--dlg-border-strong)"
            />
            {query && (
              <DialogueIconButton
                icon={X}
                label="清除搜索"
                onClick={clearSearch}
                size="sm"
                className="absolute right-0.5 top-1/2 -translate-y-1/2"
              />
            )}
          </div>
        </div>

        <div className="scrollbar-hide flex-1 overflow-y-auto py-1">
          {filteredConversations.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === activeId}
              wechat={wechatUuids.has(conversation.id)}
              onClick={() => onSelect(conversation.id)}
            />
          ))}

          {filteredConversations.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-(--dlg-text-muted)">
              没有匹配的会话
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
