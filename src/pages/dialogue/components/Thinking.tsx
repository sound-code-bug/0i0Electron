import { useEffect, useMemo, useRef, useState } from "react";
import { createTimeline, stagger } from "animejs";
import type { DialogueCharacter } from "../data";
import { shouldReduceMotion } from "@/utils/motion";
import ReasoningBlock from "./ReasoningBlock";
import { ToolChips } from "./MessageBubble";
import InteractionCard from "./InteractionCard";
import type { ToolRecord } from "../types";
import {
  isInteractionTool,
  useInteractionSnapshot,
} from "@/services/interaction-tools";

interface ThinkingProps {
  character: DialogueCharacter;
  /** 思考模式下的实时推理文本；为空时只展示生成中的等待态 */
  reasoning?: string;
  tools?: ToolRecord[];
}

function describeActiveTool(name: string): string {
  if (name === "terminal_exec") return "正在执行命令…";
  if (name.startsWith("browser_") || name === "open_webpage") {
    return "正在操作浏览器…";
  }
  if (name === "web_search") return "正在联网搜索…";
  if (name === "web_fetch") return "正在读取网页…";
  if (name === "desktop_write_file") return "正在写入文件…";
  if (name === "desktop_read_file" || name === "desktop_parse_document") {
    return "正在读取文件…";
  }
  if (name === "desktop_list_dir" || name === "desktop_list_roots") {
    return "正在查看目录…";
  }
  if (name === "desktop_system_info" || name === "desktop_now_playing") {
    return "正在读取系统信息…";
  }
  if (name === "camera_look") return "正在获取摄像头画面…";
  return "正在使用工具…";
}

export default function Thinking({
  character,
  reasoning = "",
  tools = [],
}: ThinkingProps) {
  const dotsRef = useRef<HTMLDivElement>(null);
  const [reasoningExpanded, setReasoningExpanded] = useState(false);
  const interactionSnapshot = useInteractionSnapshot();
  const uniqueTools = useMemo(
    () =>
      Array.from(
        new Map(
          tools.map((tool) => [
            tool.id || `${tool.name}:${tool.args}`,
            tool,
          ]),
        ).values(),
      ),
    [tools],
  );
  const waitingForUser = uniqueTools.some((tool) =>
    Boolean(interactionSnapshot.pending[tool.id]),
  );
  const pendingTool = uniqueTools.find((tool) =>
    Boolean(interactionSnapshot.pending[tool.id]),
  );
  const runningTool = [...uniqueTools]
    .reverse()
    .find(
      (tool) =>
        tool.status === "running" &&
        !isInteractionTool(tool.name),
    );
  const waitingAction =
    pendingTool?.name === "ask_user_choice" ? "选择" : "确认";
  const waitingLabel = reasoning
    ? `思考完成，等待你的${waitingAction}…`
    : `等待你的${waitingAction}…`;
  const statusLabel = waitingForUser
    ? waitingLabel
    : runningTool
      ? describeActiveTool(runningTool.name)
      : uniqueTools.length > 0
        ? "工具已完成，正在继续…"
        : reasoning
          ? "正在思考…"
          : "正在生成…";
  const chipTools = uniqueTools.filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !interactionSnapshot.pending[tool.id] &&
      !interactionSnapshot.resolved[tool.id],
  );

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
          {statusLabel}
        </span>
      </div>
      {/* 只有开启思考模式拿到推理文本时才展示 */}
      {reasoning && (
        <div className="ml-9 mt-3">
          <ReasoningBlock
            messageId="dialogue-thinking"
            reasoning={reasoning}
            streaming
            expanded={!waitingForUser || reasoningExpanded}
            onToggle={() => setReasoningExpanded((value) => !value)}
          />
        </div>
      )}
      {(chipTools.length > 0 || uniqueTools.length > 0) && (
        <div className="ml-9 mt-3 flex flex-col gap-2">
          {chipTools.length > 0 && <ToolChips tools={chipTools} />}
          {uniqueTools.map((tool) => (
            <InteractionCard key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  );
}
