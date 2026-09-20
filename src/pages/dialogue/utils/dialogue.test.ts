import { describe, expect, it } from "vitest";
import { initialConversations } from "../data";
import { parseSSEStream, type SSEPayload } from "@/services/api/client-chat";
import {
  appendInputText,
  buildOutgoingMessage,
  getComposerPlaceholder,
} from "./composer";
import { filterConversations } from "./search";
import { createStreamReducer } from "./sse-reducer";

describe("dialogue search", () => {
  it("keeps the original list for an empty query", () => {
    expect(filterConversations(initialConversations, "   ")).toBe(
      initialConversations,
    );
  });

  it("matches role names and conversation content", () => {
    expect(
      filterConversations(initialConversations, "苏晚晴").map(
        (conversation) => conversation.id,
      ),
    ).toEqual(["s1", "g1", "r1"]);
    expect(
      filterConversations(initialConversations, "没有影子").map(
        (conversation) => conversation.id,
      ),
    ).toEqual(["s1", "r2"]);
  });

  it("matches story chapters and conversation type labels", () => {
    expect(
      filterConversations(initialConversations, "旧车站").map(
        (conversation) => conversation.id,
      ),
    ).toEqual(["s1", "r2"]);
    expect(
      filterConversations(initialConversations, "群聊").map(
        (conversation) => conversation.id,
      ),
    ).toEqual(["g1"]);
  });
});

describe("dialogue composer helpers", () => {
  it("appends toolbar content without replacing existing input", () => {
    expect(appendInputText("你好", "（动作：）")).toBe("你好（动作：）");
  });

  it("trims text and includes an attachment when present", () => {
    expect(buildOutgoingMessage("  继续前进  ", "")).toBe("继续前进");
    expect(buildOutgoingMessage("继续前进", "线索.txt")).toBe(
      "继续前进\n\n[附件] 线索.txt",
    );
  });

  it("builds a context-aware placeholder", () => {
    expect(
      getComposerPlaceholder({
        isGroup: true,
        isStory: false,
        identityName: "旅人",
      }),
    ).toBe("对全体成员说…");
    expect(
      getComposerPlaceholder({
        isGroup: false,
        isStory: false,
        identityName: "旅人",
        responderName: "苏晚晴",
      }),
    ).toBe("以「旅人」的身份对 苏晚晴 说…");
  });
});

describe("dialogue SSE stream", () => {
  it("keeps narration and character dialogue in separate message types", () => {
    const reducer = createStreamReducer({ nextId: () => "stream-root" });
    reducer.setStreamingId("stream-root");

    let messages = reducer.reduce([], "story_narration", {
      message_type: "narration",
      content: "雨落在码头。",
    });
    messages = reducer.reduce(messages, "story_dialogue_start", {
      message_type: "dialogue",
      index: 0,
      speaker: "唐可可",
      content: "你从哪条船下来的？",
    });
    messages = reducer.reduce(messages, "done", {
      conversation_id: "conversation-1",
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: "narration",
      content: "雨落在码头。",
    });
    expect(messages[1]).toMatchObject({
      role: "assistant",
      speakerName: "唐可可",
      content: "你从哪条船下来的？",
      streaming: false,
    });
  });

  it("delivers reasoning before the final answer chunk", async () => {
    const encoder = new TextEncoder();
    const frames = [
      'event: reasoning\ndata: {"content":"先确认用户的问题"}\n\n',
      'event: chunk\ndata: {"content":"这是最终回答","message_index":0}\n\n',
      "event: done\ndata: {\"conversation_id\":\"conversation-1\"}\n\n",
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        frames.forEach((frame) => controller.enqueue(encoder.encode(frame)));
        controller.close();
      },
    });
    const events: Array<{ event: string; payload: SSEPayload }> = [];

    await parseSSEStream(
      stream,
      (event, payload) => events.push({ event, payload }),
      () => undefined,
    );

    expect(events).toEqual([
      { event: "reasoning", payload: { content: "先确认用户的问题" } },
      {
        event: "chunk",
        payload: { content: "这是最终回答", message_index: 0 },
      },
      { event: "done", payload: { conversation_id: "conversation-1" } },
    ]);
  });
});
