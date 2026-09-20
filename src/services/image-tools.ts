import {
  generateClientImage,
  type ToolResultPayload,
} from "@/services/api/client-chat";

/**
 * 文生图 Function Tool。
 *
 * 是否生成图片由文本模型根据用户意图决定，不在客户端按关键词硬编码分流。
 */
export const IMAGE_TOOLS = [
  {
    type: "function",
    function: {
      name: "image_generate",
      description:
        "根据文字描述生成图片。当用户要求画图、生成图片、创建视觉内容、设计海报或把文字转成画面时调用。工具可用时必须实际生成图片，不要只回复图片提示词或声称无法生成。",
      parameters: {
        type: "object",
        properties: {
          prompt: {
            type: "string",
            description:
              "完整、具体的图片生成提示词，保留用户要求的主体、场景、风格、构图、光线和画质等约束。",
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
        required: ["prompt"],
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

export async function executeImageTool(call: {
  tool_call_id: string;
  name: string;
  arguments: string;
}): Promise<ToolResultPayload> {
  try {
    const args = parseArgs(call.arguments);
    const prompt = String(args.prompt ?? "").trim();
    if (!prompt) {
      throw new Error("缺少图片提示词");
    }

    const response = await generateClientImage({
      prompt,
      ...(String(args.negative_prompt ?? "").trim()
        ? { negative_prompt: String(args.negative_prompt).trim() }
        : {}),
      ...(String(args.size ?? "").trim()
        ? { size: String(args.size).trim() }
        : {}),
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
        prompt,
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
  const prompt = String(parseArgs(rawArgs).prompt ?? "").trim();
  return prompt ? `生成图片：${prompt}` : "生成图片";
}
