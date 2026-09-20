import {
  characters,
  type DialogueConversation,
  type DialogueConversationType,
} from "../data";

const TYPE_LABELS: Record<DialogueConversationType, string> = {
  roleplay: "角色扮演",
  group: "群聊",
  story: "剧情",
};

function getConversationSearchText(conversation: DialogueConversation) {
  const character =
    conversation.type === "roleplay"
      ? characters[conversation.charId]
      : null;
  const memberCharacters =
    conversation.type === "group"
      ? conversation.members
      : conversation.type === "story"
        ? conversation.scene.members
        : [];
  const title =
    conversation.type === "roleplay"
      ? conversation.agentName || character?.name
      : conversation.title;
  const subtitle =
    conversation.type === "roleplay"
      ? conversation.agentTagline || character?.tagline
      : conversation.subtitle;
  const scene =
    conversation.type === "story" ? conversation.scene.chapter : "";
  const messageText = conversation.messages
    .flatMap((message) =>
      message.role === "ai" ? message.lines : [message.text],
    )
    .join(" ");

  return [
    title,
    subtitle,
    scene,
    conversation.last,
    messageText,
    TYPE_LABELS[conversation.type],
    conversation.type === "roleplay" ? conversation.agentName : character?.name,
    conversation.type === "roleplay" ? conversation.agentTagline : character?.tagline,
    ...memberCharacters.flatMap((memberId) => [
      characters[memberId]?.name,
      characters[memberId]?.tagline,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

export function filterConversations(
  conversations: DialogueConversation[],
  query: string,
) {
  const keyword = query.trim().toLocaleLowerCase();
  if (!keyword) return conversations;

  return conversations.filter((conversation) =>
    getConversationSearchText(conversation).includes(keyword),
  );
}
