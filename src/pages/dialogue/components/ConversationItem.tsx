import { characters, type DialogueConversation } from "../data";
import { attachUrl } from "@/utils/attach";

interface ConversationItemProps {
  conversation: DialogueConversation;
  active: boolean;
  wechat?: boolean;
  onClick: () => void;
}

export default function ConversationItem({
  conversation,
  active,
  wechat = false,
  onClick,
}: ConversationItemProps) {
  const isGroup = conversation.type === "group";
  const character =
    conversation.type === "roleplay"
      ? characters[conversation.charId]
      : null;
  const title =
    conversation.type === "roleplay"
      ? conversation.agentName || character?.name || "角色"
      : conversation.title;
  const color =
    conversation.type === "roleplay"
      ? conversation.agentColor || character?.color || "#64748B"
      : conversation.color || "#64748B";
  const avatar =
    conversation.type === "roleplay"
      ? conversation.agentAvatar || character?.avatar || "角"
      : conversation.avatar || "群";
  const avatarUrl =
    conversation.type === "roleplay" ? conversation.agentAvatarUrl : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`relative flex w-full items-start gap-3 px-3 py-3 text-left transition ${
        active ? "bg-(--dlg-surface)" : "hover:bg-(--dlg-surface)"
      }`}
    >
      {active && (
        <span
          className="absolute bottom-3 left-0 top-3 w-0.5 rounded-r"
          style={{ background: color }}
        />
      )}

      <div className="shrink-0">
        {isGroup ? (
          <div className="relative size-10">
            {conversation.members.slice(0, 2).map((member, index) => {
              const memberCharacter = characters[member];
              const memberColor = memberCharacter?.color || "#64748B";
              return (
                <div
                  key={member}
                  className="absolute flex size-7 items-center justify-center rounded-lg text-[11px] font-medium"
                  style={{
                    background: `${memberColor}40`,
                    border: `1px solid ${memberColor}70`,
                    color: memberColor,
                    left: index * 12,
                    top: index * 8,
                    zIndex: 2 - index,
                  }}
                >
                  {memberCharacter?.avatar || "角"}
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="flex size-10 items-center justify-center rounded-full text-sm font-medium"
            style={{
              background: `${color}35`,
              border: `1px solid ${color}60`,
              color,
            }}
          >
            {avatarUrl ? (
              <img
                src={attachUrl(avatarUrl)}
                alt={title || "角色头像"}
                className="size-full rounded-full object-cover"
              />
            ) : (
              avatar
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[13px] text-(--dlg-text)">
            {title}
          </span>
          {wechat && (
            <span className="shrink-0 rounded bg-[#07c160]/10 px-1.5 py-0.5 text-[10px] font-normal text-[#07c160]">
              微信
            </span>
          )}
          <span className="shrink-0 text-[10px] text-(--dlg-text-faint)">
            {conversation.time}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-(--dlg-text-muted)">
          {conversation.last}
        </p>
      </div>

      {conversation.unread > 0 && (
        <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] text-white">
          {conversation.unread}
        </span>
      )}
    </button>
  );
}
