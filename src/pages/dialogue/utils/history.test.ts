import { describe, expect, it } from "vitest";

import type { DialogueMessage } from "../data";
import { mergeLoadedDialogueMessages } from "./history";

describe("dialogue history merge", () => {
  it("keeps the first optimistic user message when history returns without it", () => {
    const loaded: DialogueMessage[] = [
      { id: 1, role: "ai", charId: "su", lines: ["你好"] },
    ];
    const local: DialogueMessage[] = [
      ...loaded,
      { id: -1, role: "user", text: "你好" },
    ];

    expect(mergeLoadedDialogueMessages(loaded, local)).toEqual([
      ...loaded,
      { id: -1, role: "user", text: "你好" },
    ]);
  });

  it("drops the optimistic copy after the server history contains the same message", () => {
    const loaded: DialogueMessage[] = [
      { id: 1, role: "user", text: "你好" },
      { id: 2, role: "ai", charId: "su", lines: ["你好，有什么可以帮你？"] },
    ];
    const local: DialogueMessage[] = [
      loaded[0],
      { id: -1, role: "user", text: "你好" },
    ];

    expect(mergeLoadedDialogueMessages(loaded, local)).toEqual(loaded);
  });
});
