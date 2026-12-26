import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { attachUrl } from "@/utils/attach";
import GroupAvatar from "@/components/groups/GroupAvatar";
import type { DialogueConversation } from "../data";
import { getConversationDisplay } from "../utils/conversation-display";

const SIZE_CLASSES = {
  xs: "size-6 text-[10px]",
  sm: "size-7 text-[11px]",
  md: "size-9 text-xs",
  lg: "size-10 text-sm",
} as const;

const SIZE_PX = {
  xs: 24,
  sm: 28,
  md: 36,
  lg: 40,
} as const;

interface ConversationAvatarProps {
  conversation: DialogueConversation;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
  /** 选中态：外圈品牌色光环 */
  active?: boolean;
}

/**
 * 会话头像：统一圆角方形；群聊用成员头像拼图（含当前用户）；
 * 有图片用图片，没有图片用服务端给的首字 + 身份色。
 */
export default function ConversationAvatar({
  conversation,
  size = "md",
  className,
  active = false,
}: ConversationAvatarProps) {
  const display = getConversationDisplay(conversation);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [display.avatarUrl]);

  if (conversation.type === "group") {
    const members = conversation.memberProfiles?.length
      ? conversation.memberProfiles
      : conversation.members.map((id) => ({ id, name: "", icon: "" }));
    return (
      <GroupAvatar
        members={members}
        size={SIZE_PX[size]}
        className={cn(
          active &&
            "ring-2 ring-(--color-accent)/55 ring-offset-2 ring-offset-(--dlg-panel)",
          className,
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden font-medium",
        "rounded-lg",
        SIZE_CLASSES[size],
        active &&
          "ring-2 ring-(--color-accent)/55 ring-offset-2 ring-offset-(--dlg-panel)",
        className,
      )}
      style={{
        background: `color-mix(in srgb, ${display.color} 20%, transparent)`,
        border: `1px solid color-mix(in srgb, ${display.color} 46%, transparent)`,
        color: display.color,
      }}
      aria-hidden="true"
    >
      {display.avatarUrl && !imageFailed ? (
        <img
          src={attachUrl(display.avatarUrl)}
          alt=""
          className="size-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span className="leading-none">{display.avatar}</span>
      )}
    </span>
  );
}
