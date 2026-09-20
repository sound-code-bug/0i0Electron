import { useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import {
  characters,
  type DialogueCharacter,
  type DialogueCharacterId,
  type DialogueMessage,
} from "../data";
import { shouldReduceMotion } from "@/utils/motion";
import DialogueIconButton from "./DialogueIconButton";
import Message from "./Message";
import Thinking from "./Thinking";

interface MessageTimelineProps {
  messages: DialogueMessage[];
  thinking: DialogueCharacterId | null;
  thinkingReasoning?: string;
  streamMode: boolean;
  followSignal: number;
  roleplayCharacter?: DialogueCharacter;
}

export default function MessageTimeline({
  messages,
  thinking,
  thinkingReasoning = "",
  streamMode,
  followSignal,
  roleplayCharacter,
}: MessageTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const hasStreamingReasoning = messages.some(
    (item) =>
      item.role === "ai" &&
      item.streaming &&
      Boolean(item.reasoning?.trim()),
  );

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior });
  };

  useEffect(() => {
    setIsNearBottom(true);
    scrollToBottom(shouldReduceMotion() ? "auto" : "smooth");
  }, [followSignal]);

  useEffect(() => {
    if (!isNearBottom) return;
    scrollToBottom(shouldReduceMotion() ? "auto" : "smooth");
  }, [messages, thinking, isNearBottom]);

  return (
    <>
      <div
        ref={scrollRef}
        onScroll={() => {
          const container = scrollRef.current;
          if (!container) return;
          const { scrollTop, scrollHeight, clientHeight } = container;
          setIsNearBottom(scrollHeight - scrollTop - clientHeight < 150);
        }}
        className="scrollbar-hide h-full overflow-y-auto"
        style={{ paddingTop: "20vh", paddingBottom: "34vh" }}
      >
        <div
          className="mx-auto max-w-[680px] space-y-10 px-6"
          role="log"
          aria-label="对话消息"
        >
          {messages.map((item, index) => (
            <Message
              key={item.id}
              item={item}
              isLatest={index === messages.length - 1}
              streamMode={streamMode}
              characterOverride={roleplayCharacter}
            />
          ))}
          {thinking && (
            <Thinking
              character={
                roleplayCharacter ??
                characters[thinking] ?? {
                  id: thinking,
                  name: "角色",
                  avatar: "角",
                  color: "#64748B",
                  tagline: "",
                  status: "",
                  emotion: "",
                }
              }
              reasoning={hasStreamingReasoning ? "" : thinkingReasoning}
            />
          )}
        </div>
      </div>

      {!isNearBottom && (
        <DialogueIconButton
          icon={ArrowDown}
          label="回到最新消息"
          onClick={() => {
            setIsNearBottom(true);
            scrollToBottom();
          }}
          size="lg"
          className="absolute bottom-[28vh] right-8 z-40 border border-(--dlg-border) bg-(--dlg-surface) backdrop-blur-md"
        />
      )}
    </>
  );
}
