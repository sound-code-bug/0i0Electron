import { fileToDataUrl } from "@/pages/imageGeneration/components/utils";
import { uploadChatFile } from "@/services/api/client-chat";

/** 非图片附件需要先上传到服务端，聊天接口只接收文件 ID */
export type ComposerAttachmentStatus = "uploading" | "ready" | "error";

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
  /** 非图片附件的上传状态；图片无需上传 */
  uploadStatus?: ComposerAttachmentStatus;
  /** 上传成功后后端返回的文件 ID，发送时作为 file_ids 提交 */
  serverId?: number;
  /** 上传失败原因 */
  uploadError?: string;
}

let sequence = 0;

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
      // 图片直接作为 data URL 提交，不需要上传；其它附件先标记为上传中。
      uploadStatus: image ? "ready" : "uploading",
      file,
    };
  });
}

/** 上传单个非图片附件，失败时把错误记录在附件上 */
export async function uploadComposerAttachment(
  item: ComposerAttachment,
): Promise<ComposerAttachment> {
  if (item.isImage) return item;
  if (!item.file) {
    item.uploadStatus = "error";
    item.uploadError = "文件已失效，请重新选择";
    return item;
  }
  try {
    const uploaded = await uploadChatFile(item.file);
    item.serverId = uploaded.id;
    item.uploadStatus = "ready";
    item.uploadError = undefined;
  } catch (error) {
    item.uploadStatus = "error";
    item.uploadError = error instanceof Error ? error.message : "附件上传失败";
  }
  return item;
}

/** 已上传完成的非图片附件 ID，按发送顺序去重 */
export function collectAttachmentFileIds(items: ComposerAttachment[]): number[] {
  const ids: number[] = [];
  for (const item of items) {
    if (item.isImage) continue;
    if (item.uploadStatus !== "ready") continue;
    if (!item.serverId) continue;
    if (!ids.includes(item.serverId)) ids.push(item.serverId);
  }
  return ids;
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
