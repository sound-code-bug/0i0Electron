import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
}));

vi.mock("@/services/api/client-chat", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/services/api/client-chat")>();
  return {
    ...actual,
    generateClientImage: generateMock,
  };
});

import { executeImageTool } from "./image-tools";

describe("executeImageTool", () => {
  beforeEach(() => {
    generateMock.mockReset();
    generateMock.mockResolvedValue({
      status: 200,
      info: "生成成功",
      data: {
        image_url: "attach/ai-generated/edited.jpg",
        text_model: "image-test",
      },
    });
  });

  it("forwards the conversation image when editing the original picture", async () => {
    const result = await executeImageTool(
      {
        tool_call_id: "call-edit",
        name: "image_generate",
        arguments: JSON.stringify({
          prompt: "保留人物，压掉上方多余天空，并向右扩图",
          mode: "edit",
        }),
      },
      ["attach/chat-input/2026/10/21/original.jpg"],
    );

    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        images: ["attach/chat-input/2026/10/21/original.jpg"],
        prompt: expect.stringContaining("基于提供的原图进行定向编辑"),
      }),
    );
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      mode: "edit",
      image_url: "attach/ai-generated/edited.jpg",
    });
  });

  it("does not reuse conversation images for a text-to-image request", async () => {
    await executeImageTool(
      {
        tool_call_id: "call-generate",
        name: "image_generate",
        arguments: JSON.stringify({
          prompt: "生成一张雪山湖泊照片",
          mode: "generate",
        }),
      },
      ["attach/chat-input/2026/10/21/unrelated.jpg"],
    );

    expect(generateMock).toHaveBeenCalledWith(
      expect.not.objectContaining({
        images: expect.anything(),
      }),
    );
  });

  it("reports a clear error instead of inventing an original image", async () => {
    const result = await executeImageTool({
      tool_call_id: "call-edit-missing",
      name: "image_generate",
      arguments: JSON.stringify({
        prompt: "把这张图调成冷色调",
        mode: "edit",
      }),
    });

    expect(generateMock).not.toHaveBeenCalled();
    expect(JSON.parse(result.content)).toMatchObject({
      ok: false,
      error: expect.stringContaining("没有找到可编辑的原图"),
    });
  });

  it("infers edit mode when the model omits mode but asks to retouch the image", async () => {
    await executeImageTool(
      {
        tool_call_id: "call-inferred-edit",
        name: "image_generate",
        arguments: JSON.stringify({
          prompt: "把这张图扩图并调色",
        }),
      },
      ["attach/chat-input/2026/10/21/original.jpg"],
    );

    expect(generateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        images: ["attach/chat-input/2026/10/21/original.jpg"],
      }),
    );
  });
});
