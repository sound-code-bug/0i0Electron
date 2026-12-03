import type { ComposerAttachment } from "@/components/composer/attachments";
import { uploadChatFile } from "@/services/api/client-chat";

/**
 * 长文本转附件的公共逻辑。
 *
 * 服务端有两条线：业务上限 4000 字（AI_MAX_MESSAGE_LENGTH，超过直接提示
 * 「消息过长」），请求体校验上限 20000 字（超过是 422，前端只能拿到
 * 「The given data was invalid」）。两个都不适合让用户去记，所以超过阈值
 * 就把内容包成文件走附件，模型按附件读正文。
 */

/** 超过这个字数就转附件。线上限 4000，留出余量。 */
export const LONG_TEXT_THRESHOLD = 3000;

/** 模型注入附件正文的上限（ChatFileService 的 2 万字），超过要提醒用户。 */
export const ATTACHMENT_CONTEXT_CHARS = 20000;

/** 转附件后代替原文发出的那句短消息。 */
export const LONG_TEXT_MARKER = "内容较长，已转为附件，请阅读附件内容。";

/** 把一段长文本包成文件：HTML/JSON 保留原格式，其余存成 md。 */
export function buildLongTextFile(text: string): File {
  const head = text.trimStart();
  const extension = /^<(!doctype|html|head|body|div|script|meta)/i.test(head)
    ? "html"
    : /^[[{]/.test(head)
      ? "json"
      : "md";
  const mime =
    extension === "html"
      ? "text/html"
      : extension === "json"
        ? "application/json"
        : "text/markdown";
  const stamp = new Date()
    .toLocaleString("sv-SE")
    .replace(/[-: ]/g, "")
    .slice(0, 14);
  return new File([text], `粘贴内容-${stamp}.${extension}`, { type: mime });
}

/**
 * 上传长文本并返回可直接发送的附件。
 *
 * 桌面端普通附件默认只传本地路径，这里是客户端合成的文本、没有真实路径，
 * 必须走上传接口，服务端才能把正文注入上下文。
 */
export async function uploadLongTextAsAttachment(
  text: string,
): Promise<ComposerAttachment> {
  const file = buildLongTextFile(text);
  const uploaded = await uploadChatFile(file);
  return {
    id: `auto-doc-${Date.now()}`,
    name: file.name,
    size: file.size,
    isImage: false,
    uploadStatus: "ready",
    serverId: uploaded.id,
    file,
  };
}
