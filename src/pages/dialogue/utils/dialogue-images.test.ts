import { describe, expect, it } from "vitest";
import type { DialogueMessage } from "../data";
import { getRecentDialogueImages } from "./dialogue-data";

describe("getRecentDialogueImages", () => {
  it("keeps the latest image sources in conversation order", () => {
    const messages = [
      {
        id: 1,
        role: "user",
        text: "",
        attachments: [
          {
            name: "original.jpg",
            url: "attach/chat-input/original.jpg",
            isImage: true,
          },
        ],
      },
      {
        id: 2,
        role: "ai",
        charId: "assistant",
        lines: [],
        imageUrl: "attach/ai-generated/latest.jpg",
      },
    ] satisfies DialogueMessage[];

    expect(getRecentDialogueImages(messages)).toEqual([
      "attach/ai-generated/latest.jpg",
      "attach/chat-input/original.jpg",
    ]);
  });

  it("ignores temporary blob URLs that cannot be read by the image API", () => {
    const messages = [
      {
        id: 3,
        role: "user",
        text: "",
        attachments: [
          {
            name: "temp.jpg",
            url: "blob:http://localhost/temp",
            isImage: true,
          },
          {
            name: "saved.jpg",
            url: "attach/chat-input/saved.jpg",
            isImage: true,
          },
        ],
      },
    ] satisfies DialogueMessage[];

    expect(getRecentDialogueImages(messages)).toEqual([
      "attach/chat-input/saved.jpg",
    ]);
  });
});
