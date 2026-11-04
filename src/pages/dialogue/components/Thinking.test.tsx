import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import Thinking from "./Thinking";
import { ToolChips } from "./MessageBubble";
import {
  filterThinkingReasoningByMessages,
  filterThinkingToolsByMessages,
  mergeAdjacentToolMessages,
  shouldShowThinkingPanel,
} from "./MessageTimeline";
import {
  answerInteraction,
  buildApprovalRequestForTool,
  ensureToolApproval,
  executeInteractionTool,
  resetInteractionStore,
} from "@/services/interaction-tools";
import { setTerminalApprovalMode } from "@/services/terminal-approval-mode";
import type { DialogueCharacter } from "../data";

const character: DialogueCharacter = {
  id: "su",
  name: "大肥鱼",
  avatar: "大",
  color: "#A78BFA",
  tagline: "",
  status: "在线",
  emotion: "自然",
};

afterEach(() => {
  resetInteractionStore();
  setTerminalApprovalMode("auto");
});

describe("dialogue tool activity", () => {
  it("requires explicit approval before opening the camera", () => {
    const request = buildApprovalRequestForTool({
      tool_call_id: "call-camera",
      name: "camera_look",
      arguments: JSON.stringify({ reason: "用户让我看看他" }),
    });
    expect(request?.title).toBe("调用摄像头");
    expect(request?.risk).toBe("high");
    expect(request?.options.map((option) => option.id)).toEqual([
      "allow_once",
      "deny",
    ]);
  });

  it("skips approval for camera and approval tools in full-access mode", async () => {
    setTerminalApprovalMode("full");
    const denied = await ensureToolApproval({
      tool_call_id: "call-camera-full",
      name: "camera_look",
      arguments: "{}",
    });
    expect(denied).toBeNull();

    const approval = await executeInteractionTool({
      tool_call_id: "call-approval-full",
      name: "request_user_approval",
      arguments: JSON.stringify({
        title: "查看摄像头",
        summary: "完全访问模式测试",
      }),
    });
    const payload = JSON.parse(approval.content);
    expect(payload.approved).toBe(true);
    expect(payload.decision).toBe("approve");
  });

  it("merges repeated adjacent tool-round bubbles and keeps the latest state", () => {
    const messages = [
      {
        id: 1,
        role: "ai" as const,
        charId: "su",
        speakerName: "大肥鱼",
        lines: ["唔，PowerShell 没找到。我换 cmd 试试。"],
        tools: [
          {
            id: "call-old",
            name: "terminal_exec",
            args: '{"command":"reg query camera"}',
            status: "done" as const,
          },
        ],
      },
      {
        id: 2,
        role: "ai" as const,
        charId: "su",
        speakerName: "大肥鱼",
        lines: ["唔，PowerShell 没找到。我换 cmd 试试。"],
        streaming: true,
        tools: [
          {
            id: "call-new",
            name: "terminal_exec",
            args: '{"command":"reg query camera"}',
            status: "running" as const,
          },
        ],
      },
    ];
    const merged = mergeAdjacentToolMessages(messages);
    expect(merged).toHaveLength(1);
    const message = merged[0];
    expect(message.role).toBe("ai");
    if (message.role === "ai") {
      expect(message.id).toBe(2);
      expect(message.streaming).toBe(true);
      expect(message.tools).toHaveLength(1);
      expect(message.tools?.[0]?.status).toBe("running");
    }
  });

  it("keeps tool activity in the message bubble once assistant text starts streaming", () => {
    expect(
      shouldShowThinkingPanel(
        "su",
        true,
        [
          {
            id: "call-terminal",
            name: "terminal_exec",
            args: "{}",
            status: "running",
          },
        ],
      ),
    ).toBe(false);
    expect(shouldShowThinkingPanel("su", true, [])).toBe(false);
  });

  it("hides the thinking panel after all tools have completed", () => {
    expect(
      shouldShowThinkingPanel("su", false, [
        {
          id: "call-done",
          name: "desktop_list_roots",
          args: "{}",
          status: "done",
        },
      ]),
    ).toBe(false);
  });

  it("does not repeat a completed tool round in the live activity area", () => {
    const message = {
      id: 1,
      role: "ai" as const,
      charId: "su",
      speakerName: "大肥鱼",
      lines: ["我先看看回落到哪里了。"],
      reasoning: "先检查客户端目录。",
      tools: [
        {
          id: "call-old",
          name: "terminal_exec",
          args: '{"command":"dir"}',
          status: "done" as const,
        },
      ],
    };
    const liveTools = [
      {
        id: "call-new",
        name: "terminal_exec",
        args: '{"command":"dir"}',
        status: "running" as const,
      },
    ];

    expect(filterThinkingToolsByMessages(liveTools, [message])).toEqual([]);
    expect(
      filterThinkingReasoningByMessages(
        "先检查客户端目录。",
        [message],
      ),
    ).toBe("");
  });

  it("shows a clear running-command status", () => {
    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        tools={[
          {
            id: "call-terminal",
            name: "terminal_exec",
            args: JSON.stringify({ command: "Get-Process" }),
            status: "running",
          },
        ]}
      />,
    );

    expect(html).toContain("正在执行命令…");
  });

  it("renders the generation timeline instead of a single generating label", () => {
    const now = Date.now();
    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        startedAt={now}
        stages={[
          {
            key: "understand",
            label: "理解消息",
            status: "done",
            durationMs: 420,
          },
          {
            key: "memory",
            label: "回忆长期记忆",
            status: "done",
            detail: "3 条",
          },
          {
            key: "think",
            label: "思考中",
            status: "active",
            startedAt: now,
          },
        ]}
      />,
    );

    expect(html).toContain("理解消息");
    expect(html).toContain("回忆长期记忆");
    expect(html).toContain("3 条");
    expect(html).toContain("0.4s");
    expect(html).toContain("思考中");
    expect(html).not.toContain("正在生成…");
  });

  it("collapses completed local tool records like the reasoning block", () => {
    const html = renderToStaticMarkup(
      <ToolChips
        tools={[
          {
            id: "call-done",
            name: "terminal_exec",
            args: JSON.stringify({ command: "Get-Process" }),
            label: "执行命令：Get-Process",
            status: "done",
          },
        ]}
      />,
    );

    expect(html).toContain("工具执行记录 1 项");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("执行命令：Get-Process");
  });

  it("keeps a running local tool record expanded", () => {
    const html = renderToStaticMarkup(
      <ToolChips
        tools={[
          {
            id: "call-running",
            name: "terminal_exec",
            args: JSON.stringify({ command: "Get-Process" }),
            label: "执行命令：Get-Process",
            status: "running",
          },
        ]}
      />,
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("执行命令：Get-Process");
  });

  it("shows a tool row with its target inside the process timeline", () => {
    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        stages={[
          {
            key: "understand",
            label: "理解消息",
            status: "done",
            durationMs: 300,
          },
          {
            key: "tool:call-search",
            label: "联网搜索：杭州天气",
            status: "active",
            startedAt: Date.now(),
          },
        ]}
      />,
    );

    expect(html).toContain("理解消息");
    expect(html).toContain("联网搜索：杭州天气");
  });

  it("offers to reveal reasoning from the think row", () => {
    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        reasoning="先查一下天气，再判断要不要带伞。"
        stages={[
          {
            key: "think",
            label: "正在思考…",
            status: "active",
            startedAt: Date.now(),
          },
        ]}
      />,
    );

    expect(html).toContain("查看思考");
    expect(html).toContain("思考过程");
  });

  it("expands reasoning by default when thinking mode is on", () => {
    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        reasoning="REASONING_TEXT_SHOULD_BE_VISIBLE"
        reasoningAutoExpand
      />,
    );

    expect(html).toContain("REASONING_TEXT_SHOULD_BE_VISIBLE");
    expect(html).toContain("收起思考过程");
  });

  it("keeps the approval card visible while waiting for the user", () => {
    const call = {
      tool_call_id: "call-approval",
      name: "terminal_exec",
      arguments: JSON.stringify({
        command:
          `node -e "const fs = require('fs'); ` +
          `fs.writeFileSync('camera-status.txt', 'camera check complete'); ` +
          `console.log('camera status written')"`,
      }),
    };
    void ensureToolApproval(call, { conversationId: "conversation-1" });

    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        tools={[
          {
            id: call.tool_call_id,
            name: call.name,
            args: call.arguments,
            status: "running",
          },
        ]}
      />,
    );

    expect(html).toContain("等待你的确认…");
    expect(html).toContain("执行终端命令");
    expect(html).toContain("允许一次");
  });

  it("switches from waiting for approval to running after approval", async () => {
    const call = {
      tool_call_id: "call-approved",
      name: "terminal_exec",
      arguments: JSON.stringify({ command: "Get-Process" }),
    };
    const approval = ensureToolApproval(call, {
      conversationId: "conversation-2",
    });
    answerInteraction(call.tool_call_id, {
      ok: true,
      kind: "approval",
      optionId: "allow_once",
      approved: true,
    });
    await approval;

    const html = renderToStaticMarkup(
      <Thinking
        character={character}
        tools={[
          {
            id: call.tool_call_id,
            name: call.name,
            args: call.arguments,
            status: "running",
          },
        ]}
      />,
    );

    expect(html).toContain("正在执行命令…");
    expect(html).not.toContain("工具已完成，正在继续…");
  });
});
