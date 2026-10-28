import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import Thinking from "./Thinking";
import { shouldShowThinkingPanel } from "./MessageTimeline";
import {
  answerInteraction,
  ensureToolApproval,
  resetInteractionStore,
} from "@/services/interaction-tools";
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
});

describe("dialogue tool activity", () => {
  it("keeps tool activity visible after assistant text starts streaming", () => {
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
    ).toBe(true);
    expect(shouldShowThinkingPanel("su", true, [])).toBe(false);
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
