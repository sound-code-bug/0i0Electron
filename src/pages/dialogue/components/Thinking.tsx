import { useEffect, useRef, useState } from "react";
import { createTimeline, stagger } from "animejs";
import type { DialogueCharacter } from "../data";
import { shouldReduceMotion } from "@/utils/motion";
import ReasoningBlock from "./ReasoningBlock";
import { ToolChips } from "./MessageBubble";
import type { ToolRecord } from "../types";

interface ThinkingProps {
  character: DialogueCharacter;
  reasoning?: string;
  notes?: string;
  draft?: string;
  tools?: ToolRecord[];
}

export default function Thinking({
  character,
  reasoning = "",
  notes = "",
  draft = "",
  tools = [],
}: ThinkingProps) {
  const dotsRef = useRef<HTMLDivElement>(null);
  const [reasoningExpanded, setReasoningExpanded] = useState(true);
  const thinkingText = [reasoning, notes, draft].filter(Boolean).join("\n\n");

  useEffect(() => {
    if (!dotsRef.current || shouldReduceMotion()) return;
    const dots = dotsRef.current.querySelectorAll(".dot");
    if (!dots.length) return;
    const timeline = createTimeline({ loop: true });
    timeline.add(dots, {
      translateY: [-2, 2, -2],
      opacity: [0.4, 1, 0.4],
      duration: 900,
      ease: "inOutSine",
      delay: stagger(150),
    });
    return () => {
      timeline.pause();
    };
  }, []);

  return (
    <div className="animate-fade-up">
      <div className="mb-3 flex items-center gap-3">
        <span
          className="h-px w-6"
          style={{ background: character.color, opacity: 0.5 }}
        />
        <span
          className="text-[11px] uppercase tracking-[0.3em]"
          style={{ color: character.color }}
        >
          {character.name}
        </span>
      </div>
      <div ref={dotsRef} className="flex items-center gap-2 pl-9">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="dot size-1.5 rounded-full"
            style={{ background: character.color }}
          />
        ))}
        <span className="ml-2 text-xs tracking-wider text-(--dlg-text-muted)">
          正在思考…
        </span>
      </div>
      {tools.length > 0 && (
        <div className="ml-9 mt-3">
          <ToolChips tools={tools} />
        </div>
      )}
      {thinkingText && (
        <div className="ml-9 mt-3">
          <ReasoningBlock
            messageId="dialogue-thinking"
            reasoning={thinkingText}
            streaming
            expanded={reasoningExpanded}
            onToggle={() => setReasoningExpanded((value) => !value)}
          />
        </div>
      )}
    </div>
  );
}
