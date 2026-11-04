import { describe, expect, it } from "vitest";

import {
  applyStageEvent,
  createPreviewStages,
  describeToolActivity,
  formatStageDuration,
  stagesFromStart,
} from "./process-stage";

describe("process stages", () => {
  it("formats short and long durations with one decimal under ten seconds", () => {
    expect(formatStageDuration(420)).toBe("0.4s");
    expect(formatStageDuration(3240)).toBe("3.2s");
    expect(formatStageDuration(12_400)).toBe("12s");
    expect(formatStageDuration(undefined)).toBe("");
    expect(formatStageDuration(Number.NaN)).toBe("");
  });

  it("describes running tools in the same tone as the composer trace", () => {
    expect(describeToolActivity("web_search")).toBe("正在联网搜索…");
    expect(describeToolActivity("terminal_exec")).toBe("正在执行命令…");
    expect(describeToolActivity("unknown_tool")).toBe("正在使用工具…");
  });

  it("starts with a three-step plan instead of a single generating label", () => {
    const stages = createPreviewStages(1000);
    expect(stages.map((stage) => stage.label)).toEqual([
      "正在理解你的消息…",
      "整理上下文",
      "组织回复",
    ]);
    expect(stages[0].status).toBe("active");
    expect(stages[0].startedAt).toBe(1000);
  });

  it("turns backend preflight stages into completed rows and lights thinking", () => {
    const stages = stagesFromStart(
      {
        stages: [
          { key: "understand", label: "理解消息", ms: 420 },
          { key: "memory", label: "回忆长期记忆", detail: "3 条", ms: 90 },
          { key: "context", label: "整理上下文", ms: 60 },
        ],
      },
      5000,
    );

    expect(stages).toHaveLength(4);
    expect(stages[0]).toMatchObject({
      key: "understand",
      status: "done",
      durationMs: 420,
    });
    expect(stages[1]).toMatchObject({
      key: "memory",
      detail: "3 条",
      status: "done",
    });
    expect(stages[3]).toMatchObject({
      key: "think",
      label: "正在思考…",
      status: "active",
      startedAt: 5000,
    });
  });

  it("ignores malformed start stages instead of rendering empty rows", () => {
    const stages = stagesFromStart({ stages: [null, {}, { key: "x" }] }, 1);
    expect(stages.map((stage) => stage.key)).toEqual(["think"]);
  });

  it("merges the preview into the first start without resetting time", () => {
    const stages = stagesFromStart(
      {
        stages: [
          { key: "understand", label: "理解消息", ms: 120 },
          { key: "context", label: "整理上下文", ms: 40 },
        ],
      },
      2400,
      0,
      createPreviewStages(1000),
    );

    expect(stages.map((stage) => stage.key)).toEqual([
      "understand",
      "context",
      "think",
    ]);
    // 保留本地从发送开始的耗时，而不是变成服务端更小的 preflight 耗时。
    expect(stages[0]).toMatchObject({ status: "done", durationMs: 1400 });
    expect(stages[1]).toMatchObject({ status: "done" });
    expect(stages[2]).toMatchObject({
      key: "think",
      status: "active",
      startedAt: 2400,
    });
  });

  it("appends a new think row on tool rounds instead of replaying preflight", () => {
    const first = stagesFromStart(
      {
        stages: [{ key: "understand", label: "理解消息", ms: 100 }],
      },
      1000,
      0,
      createPreviewStages(900),
    );
    const afterTool = applyStageEvent(
      first,
      { key: "tool:call-1", label: "搜索网页：天气", status: "active" },
      1500,
    );
    const second = stagesFromStart(
      {
        stages: [
          { key: "understand", label: "理解消息", ms: 30 },
          { key: "context", label: "整理上下文", ms: 10 },
        ],
      },
      2000,
      1,
      afterTool,
    );

    expect(second.filter((stage) => stage.key === "understand")).toHaveLength(1);
    expect(second.filter((stage) => stage.key === "context")).toHaveLength(1);
    expect(second.find((stage) => stage.key === "think")).toMatchObject({
      status: "done",
      label: "思考完成",
    });
    expect(second.find((stage) => stage.key === "think:1")).toMatchObject({
      status: "active",
    });
    expect(
      second.filter((stage) => stage.key.startsWith("tool:")),
    ).toHaveLength(1);
  });

  it("closes the previous phase when the next one becomes active", () => {
    const started = stagesFromStart({}, 1000);
    const replied = applyStageEvent(
      started,
      { key: "reply", label: "组织回复", status: "active" },
      2500,
    );

    expect(replied.find((stage) => stage.key === "think")).toMatchObject({
      status: "done",
      label: "思考完成",
      durationMs: 1500,
    });
    expect(replied.find((stage) => stage.key === "reply")?.status).toBe(
      "active",
    );
  });

  it("drops unfinished placeholder rows once real progress arrives", () => {
    const stages = applyStageEvent(
      createPreviewStages(1000),
      { key: "think", label: "正在思考…", status: "active" },
      1500,
    );

    expect(stages.map((stage) => stage.key)).toEqual(["understand", "think"]);
    expect(stages.some((stage) => stage.status === "pending")).toBe(false);
    expect(stages.find((stage) => stage.key === "understand")).toMatchObject({
      status: "done",
      label: "理解消息",
    });
  });

  it("closes thinking when a tool starts but lets parallel tools keep running", () => {
    let stages = stagesFromStart({}, 1000);
    stages = applyStageEvent(
      stages,
      { key: "tool:call-1", label: "联网搜索：天气", status: "active" },
      1800,
    );
    stages = applyStageEvent(
      stages,
      { key: "tool:call-2", label: "阅读网页：example.com", status: "active" },
      2000,
    );

    expect(stages.find((stage) => stage.key === "think")).toMatchObject({
      status: "done",
      label: "思考完成",
    });
    expect(stages.find((stage) => stage.key === "tool:call-1")?.status).toBe(
      "active",
    );
    expect(stages.find((stage) => stage.key === "tool:call-2")?.status).toBe(
      "active",
    );
  });

  it("uses explicit backend timings and falls back to local measurement", () => {
    let stages = createPreviewStages(1000);
    stages = applyStageEvent(
      stages,
      { key: "review", label: "检查内容", status: "active" },
      3000,
    );
    stages = applyStageEvent(
      stages,
      { key: "tool:call-1", status: "active" },
      3200,
    );
    stages = applyStageEvent(
      stages,
      { key: "tool:call-1", status: "done" },
      3600,
    );
    expect(
      stages.find((stage) => stage.key === "tool:call-1")?.durationMs,
    ).toBe(400);

    stages = applyStageEvent(
      stages,
      { key: "review", status: "done", ms: 850 },
      4000,
    );
    expect(stages.find((stage) => stage.key === "review")?.durationMs).toBe(
      850,
    );
  });
});
