import { describe, expect, it } from "vitest";

import type { DialogueMessage } from "../data";
import {
  mergeLoadedDialogueMessages,
  repairToolTurnOrder,
} from "./history";

describe("mergeLoadedDialogueMessages", () => {
  it("keeps a newly sent user bubble and its running tool when cache arrives late", () => {
    const cached: DialogueMessage[] = [
      {
        id: 1,
        role: "ai",
        charId: "su",
        lines: ["旧消息"],
        timestamp: 500,
      },
    ];
    const current: DialogueMessage[] = [
      {
        id: -1,
        role: "user",
        text: "今天什么天气",
        timestamp: 1_000,
      },
      {
        id: 2,
        role: "ai",
        charId: "su",
        lines: [],
        streaming: true,
        timestamp: 1_050,
        tools: [
          {
            id: "weather-call",
            name: "weather_now",
            args: "{}",
            status: "running",
          },
        ],
      },
    ];

    const merged = mergeLoadedDialogueMessages(cached, current);

    expect(merged.map((message) => message.role)).toEqual([
      "ai",
      "user",
      "ai",
    ]);
    expect(merged[1]).toMatchObject({ text: "今天什么天气" });
    expect(merged[2]).toMatchObject({
      tools: [{ id: "weather-call", status: "running" }],
    });
  });

  it("keeps the longer local wait when server elapsed starts later", () => {
    const loaded: DialogueMessage[] = [
      {
        id: 8,
        role: "ai",
        charId: "su",
        lines: ["行，那就先不动。"],
        timestamp: 2_000,
        elapsedMs: 4700,
        pointsConsumed: 6.38,
      },
    ];
    const current: DialogueMessage[] = [
      {
        id: 99,
        role: "ai",
        charId: "su",
        lines: ["行，那就先不动。"],
        timestamp: 1_800,
        elapsedMs: 7000,
      },
    ];

    const merged = mergeLoadedDialogueMessages(loaded, current);
    expect(merged[0]).toMatchObject({ elapsedMs: 7000, pointsConsumed: 6.38 });
  });

  it("keeps local voiceReply when server history replaces the finished AI message", () => {
    const loaded: DialogueMessage[] = [
      {
        id: 8,
        role: "ai",
        charId: "su",
        lines: ["第一段。", "第二段。"],
        timestamp: 2_000,
      },
    ];
    const current: DialogueMessage[] = [
      {
        id: 99,
        role: "ai",
        charId: "su",
        lines: ["第一段。", "第二段。"],
        timestamp: 1_800,
        voiceReply: true,
      },
    ];

    const merged = mergeLoadedDialogueMessages(loaded, current);
    expect(merged[0]).toMatchObject({ id: 8, voiceReply: true });
  });
});

describe("repairToolTurnOrder", () => {
  it("moves a same-turn tool message from before the user back below it", () => {
    const messages: DialogueMessage[] = [
      {
        id: 1,
        role: "ai",
        charId: "su",
        lines: ["我看看天气。"],
        timestamp: 1_040,
      },
      {
        id: 3,
        role: "ai",
        charId: "su",
        lines: [],
        timestamp: 1_050,
        tools: [
          {
            id: "weather-call",
            name: "weather_now",
            args: "{}",
            status: "done",
          },
        ],
      },
      {
        id: 2,
        role: "user",
        text: "今天什么天气",
        timestamp: 1_000,
      },
      {
        id: 4,
        role: "ai",
        charId: "su",
        lines: ["郑州今天多云。"],
        timestamp: 1_100,
      },
    ];

    const repaired = repairToolTurnOrder(messages);

    expect(repaired.map((message) => message.role)).toEqual([
      "user",
      "ai",
      "ai",
      "ai",
    ]);
    expect(repaired[0]).toMatchObject({ text: "今天什么天气" });
    expect(repaired[1]).toMatchObject({ lines: ["我看看天气。"] });
    expect(repaired[2]).toMatchObject({ tools: [{ id: "weather-call" }] });
  });

  it("keeps an older interrupted tool turn before the new user message", () => {
    const messages: DialogueMessage[] = [
      {
        id: 1,
        role: "ai",
        charId: "su",
        lines: [],
        timestamp: 500,
        tools: [
          {
            id: "old-call",
            name: "browser_snapshot",
            args: "{}",
            status: "error",
          },
        ],
      },
      {
        id: 2,
        role: "user",
        text: "继续",
        timestamp: 1_000,
      },
    ];

    expect(repairToolTurnOrder(messages)).toEqual(messages);
  });
});
