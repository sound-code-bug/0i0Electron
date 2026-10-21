import { fileToDataUrl } from "@/pages/imageGeneration/components/utils";
import { uploadChatFile } from "@/services/api/client-chat";

/** 输入框内待发送的附件 */
export interface ComposerAttachment {
  id: string;
  name: string;
  size: number;
  isImage: boolean;
  /** 本地预览地址（图片为 blob URL） */
  previewUrl?: string;
  /** 已转换的图片 data URL，避免重复压缩 */
  dataUrl?: string;
  /** 拖拽/选择得到的原始文件 */
  file?: File;
  /** 后端文件上传成功后返回的 ID；图片附件不使用 */
  serverId?: number;
  /** 非图片附件在选择后立即进入上传流程 */
  uploadStatus?: "uploading" | "ready" | "error";
  uploadError?: string;
}

let sequence = 0;

/** 与后端 ChatFileService 的可提取文本类型保持一致。 */
export const CHAT_FILE_ACCEPT = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".svg",
  ".heic",
  ".csv",
  ".tsv",
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".jsonl",
  ".xml",
  ".yaml",
  ".yml",
  ".log",
  ".ini",
  ".conf",
  ".html",
  ".htm",
  ".css",
  ".js",
  ".ts",
  ".tsx",
  ".jsx",
  ".php",
  ".py",
  ".java",
  ".go",
  ".rs",
  ".sql",
  ".sh",
  ".bat",
  ".ps1",
].join(",");

function createId(): string {
  sequence += 1;
  return `attachment-${Date.now()}-${sequence}`;
}

export function isImageFile(file: File): boolean {
  return /^image\//i.test(file.type);
}

export function createComposerAttachments(files: File[]): ComposerAttachment[] {
  return files.map((file) => {
    const image = isImageFile(file);
    return {
      id: createId(),
      name: file.name || "未命名文件",
      size: file.size,
      isImage: image,
      previewUrl: image ? URL.createObjectURL(file) : undefined,
      file,
      uploadStatus: image ? "ready" : "uploading",
    };
  });
}

export async function uploadComposerAttachment(
  item: ComposerAttachment,
): Promise<ComposerAttachment> {
  if (item.isImage || item.serverId) {
    return { ...item, uploadStatus: "ready", uploadError: undefined };
  }
  if (!item.file) {
    throw new Error("附件已失效，请重新选择");
  }

  const uploaded = await uploadChatFile(item.file);
  return {
    ...item,
    serverId: uploaded.id,
    uploadStatus: "ready",
    uploadError: undefined,
  };
}

export function isComposerAttachmentReady(item: ComposerAttachment): boolean {
  return item.isImage || Boolean(item.serverId && item.uploadStatus !== "error");
}

/** 释放本地预览地址；data URL 无需释放 */
export function releaseComposerAttachment(item: ComposerAttachment): void {
  if (item.previewUrl?.startsWith("blob:")) {
    URL.revokeObjectURL(item.previewUrl);
  }
}

/** 把图片附件转换成后端可识别的 data URL（最多 4 张） */
export async function resolveAttachmentImages(
  items: ComposerAttachment[],
): Promise<string[]> {
  const result: string[] = [];
  for (const item of items) {
    if (result.length >= 4) break;
    if (!item.isImage) continue;
    if (item.dataUrl) {
      result.push(item.dataUrl);
      continue;
    }
    if (!item.file) continue;
    try {
      const dataUrl = await fileToDataUrl(item.file);
      item.dataUrl = dataUrl;
      result.push(dataUrl);
    } catch {
      // 单张图片读取失败时跳过，不影响其余附件发送。
    }
  }
  return result;
}
