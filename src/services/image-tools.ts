import {
  generateClientImage,
  type ToolResultPayload,
} from "@/services/api/client-chat";

/**
 * 文生图 / 原图编辑 Function Tool。
 *
 * 是否生成或编辑图片由文本模型根据用户意图决定，不在客户端按关键词硬编码分流。
 */
export const IMAGE_TOOLS = [
  {
    type: "function",
    function: {
      name: "image_generate",
      description:
        "生成图片，或基于用户当前上传/最近发送的图片进行修图、扩图、换背景、改风格等编辑。用户要求修改已有图片时必须使用 mode=edit，工具会自动带上原图；禁止声称没有图片编辑能力或改画一张无关的新图。",
      parameters: {
        type: "object",
        properties: {
          prompt: {
            type: "string",
            description:
              "完整、具体的图片提示词。编辑模式下要明确保留哪些主体、身份、构图和细节，并准确描述要修改或扩展的部分。",
          },
          mode: {
            type: "string",
            enum: ["generate", "edit"],
            description:
              "纯文字生成图片用 generate；基于原图修图、扩图、调色、换背景或风格化用 edit。",
          },
          negative_prompt: {
            type: "string",
            description: "不希望出现在画面中的内容，可选。",
          },
          size: {
            type: "string",
            description:
              "图片尺寸，优先使用 1024x1024、1024x768、768x1024、1024x576 或 576x1024。",
          },
        },
        required: ["prompt", "mode"],
        additionalProperties: false,
      },
    },
  },
] as const;

export const IMAGE_TOOL_NAMES = new Set<string>(
  IMAGE_TOOLS.map((tool) => tool.function.name),
);

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}") as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function resolveImageMode(
  args: Record<string, unknown>,
  prompt: string,
  sourceImages: string[],
): "generate" | "edit" {
  if (args.mode === "edit" || args.mode === "generate") return args.mode;
  if (
    sourceImages.length > 0 &&
    /(修图|编辑|扩图|调色|换背景|原图|这张图|这张图片|该扩图)/u.test(prompt)
  ) {
    return "edit";
  }
  return "generate";
}

export async function executeImageTool(
  call: {
    tool_call_id: string;
    name: string;
    arguments: string;
  },
  sourceImages: string[] = [],
): Promise<ToolResultPayload> {
  try {
    const args = parseArgs(call.arguments);
    const prompt = String(args.prompt ?? "").trim();
    const mode = resolveImageMode(args, prompt, sourceImages);
    if (!prompt) {
      throw new Error("缺少图片提示词");
    }

    const images =
      mode === "edit"
        ? Array.from(
            new Set(
              sourceImages
                .map((image) => image.trim())
                .filter(Boolean),
            ),
          ).slice(0, 4)
        : [];
    if (mode === "edit" && images.length === 0) {
      throw new Error("没有找到可编辑的原图，请重新上传图片或明确选择要修改的图片");
    }

    const effectivePrompt =
      mode === "edit"
        ? [
            "基于提供的原图进行定向编辑，保持未被要求修改的主体身份、构图和画面元素。",
            "需要扩图时，向画面外侧自然延伸并匹配原图的光线、透视、色彩和材质。",
            `编辑要求：${prompt}`,
          ].join("\n")
        : prompt;

    const response = await generateClientImage({
      prompt: effectivePrompt,
      ...(String(args.negative_prompt ?? "").trim()
        ? { negative_prompt: String(args.negative_prompt).trim() }
        : {}),
      ...(String(args.size ?? "").trim()
        ? { size: String(args.size).trim() }
        : {}),
      ...(images.length ? { images } : {}),
    });
    if (response.status !== 200 || !response.data?.image_url) {
      throw new Error(response.info || "图片生成失败");
    }

    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify({
        ok: true,
        image_url: response.data.image_url,
        revised_prompt: response.data.revised_prompt ?? null,
        model: response.data.text_model ?? null,
        prompt: effectivePrompt,
        mode,
      }),
    };
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || "{}",
      content: JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
    };
  }
}

export function describeImageTool(rawArgs: string): string {
  const args = parseArgs(rawArgs);
  const prompt = String(args.prompt ?? "").trim();
  const action = args.mode === "edit" ? "编辑图片" : "生成图片";
  return prompt ? `${action}：${prompt}` : action;
}
