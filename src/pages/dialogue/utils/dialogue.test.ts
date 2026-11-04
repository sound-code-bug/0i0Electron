import { describe, expect, it } from "vitest";
import { initialConversations } from "../data";
import { parseSSEStream, type SSEPayload } from "@/services/api/client-chat";
import {
  appendInputText,
  buildOutgoingMessage,
  getComposerPlaceholder,
  splitAttachmentMarkers,
} from "./composer";
import { filterConversations } from "./search";
import { createStreamReducer } from "./sse-reducer";
import {
  applyStoryState,
  buildStoryMessages,
  endDialogueStreaming,
  normalizeDialogueHistory,
  splitDialogueReplySegments,
  toDialogueCharacter,
  toDialogueConversation,
  toDialogueMessages,
} from "./dialogue-data";

describe("dialogue reply bubbles", () => {
  it("turns each quoted paragraph into one bubble", () => {
    expect(
      splitDialogueReplySegments(
        "“本鲸是大肥鱼。”\n\n“你问这个干嘛，饭都凉了。”",
      ),
    ).toEqual(["本鲸是大肥鱼。", "你问这个干嘛，饭都凉了。"]);
  });

  it("supports Chinese corner quotes and keeps overflow as separate bubbles", () => {
    expect(
      splitDialogueReplySegments(
        "「先吃饭。」「不吃。」\n\n没得商量。",
      ),
    ).toEqual(["先吃饭。", "不吃。", "没得商量。"]);
  });

  it("keeps quotes inside a paragraph instead of creating extra bubbles", () => {
    expect(
      splitDialogueReplySegments(
        "真的？\n\n那我是不是终于有“手”了。\n\n别给我开太高权限哦，我怕乱碰。",
      ),
    ).toEqual([
      "真的？",
      "那我是不是终于有“手”了。",
      "别给我开太高权限哦，我怕乱碰。",
    ]);
  });

  it("removes only the outer quote while preserving inner quotes", () => {
    expect(
      splitDialogueReplySegments(
        "“他说‘别乱碰’，然后又把“手”收了回去。”\n\n“真的？”",
      ),
    ).toEqual([
      "他说‘别乱碰’，然后又把“手”收了回去。",
      "真的？",
    ]);
  });

  it("falls back to paragraph breaks when no quotes are present", () => {
    expect(splitDialogueReplySegments("第一段\n\n第二段")).toEqual([
      "第一段",
      "第二段",
    ]);
  });

  it("splits streaming bubbles on single line breaks", () => {
    expect(
      splitDialogueReplySegments("嗯……\n忙到把我晾这儿啦。\n不过你来了就好。"),
    ).toEqual(["嗯……", "忙到把我晾这儿啦。", "不过你来了就好。"]);
  });

  it("keeps source order when the same reply streams in character pieces", () => {
    const reply = "第一句。\n第二句。\n第三句。";
    const finalSegments: string[] = [];
    let accumulated = "";
    // 模拟 SSE 逐字下发：每个分片都重新拆分一次，最终结果必须与整段一致。
    for (const character of reply) {
      accumulated += character;
      finalSegments.splice(
        0,
        finalSegments.length,
        ...splitDialogueReplySegments(accumulated),
      );
    }
    expect(finalSegments).toEqual(["第一句。", "第二句。", "第三句。"]);
    expect(splitDialogueReplySegments(reply)).toEqual([
      "第一句。",
      "第二句。",
      "第三句。",
    ]);
  });

  it("maps stored quoted replies to separate bubble lines", () => {
    expect(
      toDialogueMessages([
        {
          id: 20,
          role: "assistant",
          content: "“第一句。”\n\n“第二句。”",
          created_at: "",
          msg_type: "text",
        },
      ]),
    ).toEqual([
      {
        id: 20,
        role: "ai",
        charId: "su",
        lines: ["第一句。", "第二句。"],
        imageUrl: undefined,
        reasoning: undefined,
        tools: [],
        memoryUsed: undefined,
      },
    ]);
  });

  it("does not restore historical running tools as endless loading rows", () => {
    expect(
      toDialogueMessages([
        {
          id: 21,
          role: "assistant",
          content: "正在尝试。",
          created_at: "",
          msg_type: "tool",
          tools: [
            {
              id: "call-old-command",
              name: "terminal_exec",
              arguments: JSON.stringify({ command: "Get-Process" }),
              status: "running",
              result: "",
            },
          ],
        },
      ])[0],
    ).toMatchObject({
      tools: [
        {
          id: "call-old-command",
          status: "error",
        },
      ],
    });
  });

  it("clears every streaming bubble when a request ends abnormally", () => {
    const messages = [
      { id: 1, role: "user" as const, text: "继续" },
      {
        id: 2,
        role: "ai" as const,
        charId: "su",
        lines: ["说到一半"],
        streaming: true,
      },
      {
        id: 3,
        role: "narration" as const,
        text: "雨还没停。",
        streaming: true,
      },
    ];

    const ended = endDialogueStreaming(messages);

    expect(ended).toEqual([
      messages[0],
      { ...messages[1], streaming: false },
      { ...messages[2], streaming: false },
    ]);
    expect(messages[1].streaming).toBe(true);
  });

  it("marks unfinished historical tools as interrupted when streaming ends", () => {
    const messages = [
      {
        id: 30,
        role: "ai" as const,
        charId: "su" as const,
        lines: ["我先打开页面看看。"],
        streaming: true,
        tools: [
          {
            id: "call-browser",
            name: "browser_open",
            args: "{}",
            status: "running" as const,
          },
        ],
      },
    ];

    const ended = endDialogueStreaming(messages);
    expect(ended[0]).toMatchObject({
      streaming: false,
      tools: [{ id: "call-browser", status: "error" }],
    });
  });

  it("collapses duplicate user retries inside one unfinished tool round", () => {
    const normalized = normalizeDialogueHistory([
      {
        id: 1,
        role: "user",
        content: "打开这个页面",
        created_at: "",
      },
      {
        id: 2,
        role: "assistant",
        content: "",
        created_at: "",
        msg_type: "tool",
        reasoning_content: "旧的工具思考残留",
        tools: [
          {
            id: "call-1",
            name: "browser_open",
            arguments: "{}",
            status: "running",
          },
        ],
      },
      {
        id: 3,
        role: "user",
        content: "打开这个页面",
        created_at: "",
      },
      {
        id: 4,
        role: "assistant",
        content: "",
        created_at: "",
        msg_type: "tool",
        tools: [
          {
            id: "call-2",
            name: "browser_open",
            arguments: "{}",
            status: "done",
          },
        ],
      },
      {
        id: 5,
        role: "assistant",
        content: "页面已经打开。",
        created_at: "",
        msg_type: "text",
      },
    ]);

    expect(normalized.map((message) => message.id)).toEqual([1, 5]);
    expect(normalized[1].tools).toHaveLength(2);
  });

  it("keeps the same user text after a completed assistant reply", () => {
    const normalized = normalizeDialogueHistory([
      {
        id: 1,
        role: "user",
        content: "继续",
        created_at: "",
      },
      {
        id: 2,
        role: "assistant",
        content: "已经继续完成。",
        created_at: "",
        msg_type: "text",
      },
      {
        id: 3,
        role: "user",
        content: "继续",
        created_at: "",
      },
    ]);

    expect(normalized.map((message) => message.id)).toEqual([1, 2, 3]);
  });

  it("interrupts running tools when the stream reports an error", () => {
    const reducer = createStreamReducer({ nextId: () => "stream-error" });
    reducer.setStreamingId("stream-error");
    let messages = reducer.reduce([], "chunk", {
      content: "正在打开。",
      message_index: 0,
    });
    messages = reducer.reduce(messages, "tool_call", {
      tool_call_id: "call-error",
      name: "browser_open",
      arguments: "{}",
    });
    messages = reducer.reduce(messages, "error", {
      message: "连接中断",
    });

    expect(messages[0]).toMatchObject({
      streaming: false,
      tools: [{ id: "call-error", status: "error" }],
    });
  });
});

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

  it("splits attachment markers out of the bubble text", () => {
    expect(splitAttachmentMarkers("继续前进\n\n[附件] 线索.txt")).toEqual({
      text: "继续前进",
      files: ["线索.txt"],
    });
    expect(splitAttachmentMarkers("[附件] a.txt、b.txt")).toEqual({
      text: "",
      files: ["a.txt", "b.txt"],
    });
    expect(splitAttachmentMarkers("没有附件")).toEqual({
      text: "没有附件",
      files: [],
    });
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

describe("dialogue story messages", () => {
  it("builds narration and character dialogue as separate messages", () => {
    expect(
      buildStoryMessages(100, "雨落在码头。", [
        { speaker: "唐可可", content: "你从哪条船下来的？" },
      ]),
    ).toEqual([
      {
        id: 100,
        role: "narration",
        text: "雨落在码头。",
      },
      {
        id: 101,
        role: "ai",
        charId: "story-唐可可",
        speakerName: "唐可可",
        lines: ["你从哪条船下来的？"],
        streaming: false,
      },
    ]);
  });

  it("marks the final message with the long-term memory usage count", () => {
    expect(
      buildStoryMessages(
        200,
        "雨落在码头。",
        [{ speaker: "唐可可", content: "你从哪条船下来的？" }],
        false,
        4,
      ),
    ).toEqual([
      {
        id: 200,
        role: "narration",
        text: "雨落在码头。",
      },
      {
        id: 201,
        role: "ai",
        charId: "story-唐可可",
        speakerName: "唐可可",
        lines: ["你从哪条船下来的？"],
        streaming: false,
        memoryUsed: 4,
      },
    ]);
  });

  it("restores memory usage when loading stored history", () => {
    expect(
      toDialogueMessages([
        {
          id: 10,
          role: "assistant",
          content: "",
          created_at: "",
          msg_type: "story",
          metadata: {
            narration: "雨落在码头。",
            dialogue: [{ speaker: "唐可可", content: "你从哪条船下来的？" }],
            agent_memory_used: 3,
          },
        },
      ]),
    ).toEqual([
      {
        id: 10_000,
        role: "narration",
        text: "雨落在码头。",
      },
      {
        id: 10_001,
        role: "ai",
        charId: "story-唐可可",
        speakerName: "唐可可",
        lines: ["你从哪条船下来的？"],
        memoryUsed: 3,
      },
    ]);
  });

  it("restores a legacy attachment marker as a file card after refresh", () => {
    expect(
      toDialogueMessages([
        {
          id: 12,
          role: "user",
          content: "能不能看到这个文件内容 [附件] flow_wkcard.csv",
          created_at: "",
        },
      ]),
    ).toEqual([
      {
        id: 12,
        role: "user",
        text: "能不能看到这个文件内容",
        attachments: [{ name: "flow_wkcard.csv", isImage: false }],
      },
    ]);
  });
});

describe("dialogue conversation mapping", () => {
  it("maps story state and excludes the story host from character members", () => {
    const conversation = toDialogueConversation({
      id: 1,
      uuid: "story-1",
      agent_id: 25,
      text_model: "deepseek",
      title: "长安夜行录",
      story_name: "长安夜行录",
      last_message_at: "",
      created_at: "",
      unread_count: 0,
      members: [25, 19, 20],
      story_state: {
        chapter: "第一幕·迷雾初起",
        progress: 2,
      },
    });

    expect(conversation.type).toBe("story");
    if (conversation.type !== "story") return;
    expect(conversation.scene.members).toEqual(["19", "20"]);
    expect(conversation.scene.progress).toBe(2);
    expect(conversation.scene.chapter).toBe("第一幕·迷雾初起");
  });

  it("updates story progress without replacing unrelated scene state", () => {
    const conversation = toDialogueConversation({
      id: 3,
      uuid: "story-3",
      agent_id: 25,
      text_model: "deepseek",
      title: "长安夜行录",
      story_name: "长安夜行录",
      last_message_at: "",
      created_at: "",
      unread_count: 0,
      members: [25, 19],
      story_state: { progress: 8, chapter: "第二幕" },
    });

    const updated = applyStoryState(conversation, {
      progress: 120,
      chapter: "第三幕",
    });

    expect(updated.type).toBe("story");
    if (updated.type !== "story") return;
    expect(updated.scene.progress).toBe(100);
    expect(updated.scene.chapter).toBe("第三幕");
    expect(updated.scene.members).toEqual(["19"]);
  });

  it("maps agent details into a display character", () => {
    expect(
      toDialogueCharacter("19", {
        name: "顾清岚",
        avatar: "/storage/gu-qinglan.png",
        description: "夜巡司校尉",
      }),
    ).toMatchObject({
      id: "19",
      name: "顾清岚",
      tagline: "夜巡司校尉",
      avatarUrl: "/storage/gu-qinglan.png",
    });
  });

  it("supports member objects and removes duplicate IDs", () => {
    const conversation = toDialogueConversation({
      id: 2,
      uuid: "group-1",
      agent_id: 1,
      text_model: "deepseek",
      title: "测试群聊",
      conv_type: 2,
      last_message_at: "",
      created_at: "",
      unread_count: 0,
      members: [{ agent_id: 25 }, { id: "19" }, { agent_id: 25 }],
    });

    expect(conversation.type).toBe("group");
    expect(conversation.type === "group" ? conversation.members : []).toEqual([
      "25",
      "19",
    ]);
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
      'event: done\ndata: {"conversation_id":"conversation-1"}\n\n',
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

  it("finishes on an event-only done frame without waiting for stream close", async () => {
    const encoder = new TextEncoder();
    let controller:
      | ReadableStreamDefaultController<Uint8Array>
      | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(nextController) {
        controller = nextController;
        nextController.enqueue(
          encoder.encode(
            'event: start\ndata: {"conversation_id":"conversation-1"}\n\n' +
              'event: chunk\ndata: {"content":"收到","message_index":0}\n\n' +
              "event: done\n\n",
          ),
        );
        // 故意不关闭流，模拟后端发送 done 后仍保持 SSE 连接。
      },
    });
    const events: string[] = [];
    let doneCalls = 0;

    const outcome = await Promise.race([
      parseSSEStream(
        stream,
        (event) => events.push(event),
        () => {
          doneCalls += 1;
        },
      ).then(() => "finished"),
      new Promise<string>((resolve) => {
        setTimeout(() => resolve("timeout"), 200);
      }),
    ]);

    controller?.close();
    expect(outcome).toBe("finished");
    expect(doneCalls).toBe(1);
    expect(events).toEqual(["start", "chunk"]);
  });

  it("parses a final SSE frame that has no trailing blank line", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'event: done\ndata: {"conversation_id":"conversation-2"}',
          ),
        );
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
      {
        event: "done",
        payload: { conversation_id: "conversation-2" },
      },
    ]);
  });

  it("rejects an idle stream instead of leaving callers pending forever", async () => {
    const stream = new ReadableStream<Uint8Array>({
      // 不发送数据也不关闭，模拟代理一直保持 SSE 连接。
      start() {},
    });

    await expect(
      parseSSEStream(
        stream,
        () => undefined,
        () => undefined,
        undefined,
        { idleTimeoutMs: 30 },
      ),
    ).rejects.toThrow("对话响应超时");
  });
});
