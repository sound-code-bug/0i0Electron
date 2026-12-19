import { describe, expect, it } from "vitest";
import type { ToolRecord } from "../types";
import {
  applyStageEvent,
  createPreviewStages,
  describePlaceholderActivity,
  placeholderStageRows,
  stagesFromStart,
  toolStageRows,
} from "./process-stage";

describe("group relay process stages", () => {
  it("starts a clean stage list when a different speaker takes the turn", () => {
    const first = stagesFromStart(
      {
        speaker_agent_id: 1,
        stages: [{ key: "understand", label: "请求与网络", ms: 1000 }],
      },
      Date.now(),
      0,
      createPreviewStages(),
    );
    const review = applyStageEvent(first, {
      speaker_agent_id: 1,
      key: "review",
      label: "最后校对一下",
      status: "active",
    });
    const next = stagesFromStart(
      {
        speaker_agent_id: 2,
        stages: [{ key: "understand", label: "请求与网络", ms: 900 }],
      },
      Date.now(),
      0,
      review,
    );
    expect(next.some((stage) => stage.key === "review")).toBe(false);
    expect(next.find((stage) => stage.key === "understand")?.speakerAgentId).toBe(2);
  });

  it("keeps same-speaker stage history across tool rounds", () => {
    const first = stagesFromStart(
      { speaker_agent_id: 7, stages: [{ key: "understand", label: "请求与网络", ms: 1000 }] },
      Date.now(),
      0,
      createPreviewStages(),
    );
    const next = stagesFromStart(
      { speaker_agent_id: 7, stages: [{ key: "understand", label: "请求与网络", ms: 1000 }] },
      Date.now(),
      1,
      first,
    );
    expect(next.filter((stage) => stage.key === "understand")).toHaveLength(1);
    expect(next.every((stage) => stage.speakerAgentId === 7)).toBe(true);
  });
});

describe("waiting area tool steps", () => {
  const tools: ToolRecord[] = [
    {
      id: "call-1",
      name: "list_capabilities",
      args: "{}",
      label: "查看可用能力：全部",
      status: "done",
      startedAt: 1000,
      durationMs: 700,
    },
    {
      id: "call-2",
      name: "terminal_exec",
      args: '{"command":"pnpm dev"}',
      label: "执行命令：pnpm dev",
      status: "running",
      startedAt: 1700,
    },
  ];

  it("uses concrete tool actions as waiting steps without generic stages", () => {
    const stages = toolStageRows(tools);
    expect(stages.map((stage) => stage.label)).toEqual([
      "查看可用能力：全部",
      "执行命令：pnpm dev",
    ]);
    expect(stages.every((stage) => stage.key.startsWith("tool:"))).toBe(true);
    expect(stages[0].durationMs).toBe(700);

    const rows = placeholderStageRows(stages, [tools[1]]);
    expect(rows.map((row) => row.label)).toEqual(["查看可用能力：全部"]);
    expect(rows[0].status).toBe("done");
  });

  it("keeps the running command as the live action", () => {
    const stages = toolStageRows(tools);
    const activity = describePlaceholderActivity(stages, [tools[1]]);
    expect(activity.label).toBe("执行命令：pnpm dev");

    const withGeneric = [
      {
        key: "understand",
        label: "看了你的消息",
        status: "done" as const,
      },
      ...stages,
    ];
    expect(
      placeholderStageRows(withGeneric, [tools[1]]).some((row) =>
        row.key.startsWith("tool:"),
      ),
    ).toBe(true);
    expect(
      placeholderStageRows(withGeneric, [tools[1]]).some(
        (row) => row.key === "understand",
      ),
    ).toBe(false);
  });

  it("keeps the latest state when the same tool record is updated", () => {
    const stages = toolStageRows([
      tools[1],
      {
        ...tools[1],
        status: "done",
        durationMs: 1200,
        result: "ok",
      },
    ]);
    expect(stages).toHaveLength(1);
    expect(stages[0].status).toBe("done");
    expect(stages[0].durationMs).toBe(1200);
  });
});
