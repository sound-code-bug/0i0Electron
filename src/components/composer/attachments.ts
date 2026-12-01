import { fileToDataUrl } from "@/pages/imageGeneration/components/utils";
import { uploadChatFile } from "@/services/api/client-chat";

/**
 * 单轮最多携带的附件数。
 *
 * 之前写死 4，选第 5 张就被拦；这里放到 12，并与后端
 * `MAX_INPUT_IMAGES` / `MAX_INPUT_FILES` 保持一致。
 */
export const MAX_COMPOSER_ATTACHMENTS = 12;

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
  /**
   * 桌面端本地绝对路径。非图片附件默认不上传服务端，
   * 由模型调用本机工具直接处理这个路径。
   */
  localPath?: string;
  /** 非图片附件的上传状态；图片无需上传 */
  uploadStatus?: ComposerAttachmentStatus;
  /** 上传成功后后端返回的文件 ID，发送时作为 file_ids 提交 */
  serverId?: number;
  /** 上传失败原因 */
  uploadError?: string;
  /**
   * 来自素材库时记录维度（garment/action/scene…）。
   * 同一维度只保留一张，再选会替换掉旧的。
   */
  wardrobeType?: string;
  /** 来源素材的 id：抽屉靠它回显勾选状态，附件清空后勾选自动消失 */
  wardrobeAssetId?: number;
}

/** 素材维度的中文名：附件缩略图下方要标出来源类型 */
export const WARDROBE_TYPE_LABELS: Record<string, string> = {
  garment: "服装",
  action: "动作",
  scene: "场景",
  hair: "发型",
  expression: "表情",
  props: "道具",
  lighting: "光影",
  furniture: "家具",
  face: "面部",
  character: "人物",
  body: "身材",
};

export function wardrobeTypeLabel(type: string | undefined): string {
  if (!type) return "";
  return WARDROBE_TYPE_LABELS[type] ?? "素材";
}

let sequence = 0;

function createId(): string {
  sequence += 1;
  return `attachment-${Date.now()}-${sequence}`;
}

export function isImageFile(file: File): boolean {
  return /^image\//i.test(file.type);
}

/**
 * data URL → Blob（不经过 fetch）。
 *
 * 页面 CSP 的 connect-src 只放行 'self' 和 https:，fetch('data:...') 会被
 * 拦截；独立素材库窗口回传的正是 data URL，走 fetch 就会报
 * 「素材图片加载失败」。这里自己解码 base64。
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex < 0) throw new Error("无效的 data URL");
  const meta = dataUrl.slice(0, commaIndex);
  const payload = dataUrl.slice(commaIndex + 1);
  const mime = /data:([^;,]+)/i.exec(meta)?.[1] ?? "image/webp";
  const isBase64 = /;base64/i.test(meta);
  const binary = isBase64 ? atob(payload) : decodeURIComponent(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function createComposerAttachments(files: File[]): ComposerAttachment[] {
  const hasDesktopBridge =
    typeof window !== "undefined" && Boolean(window.fileTools);
  return files.map((file) => {
    const image = isImageFile(file);
    let localPath = "";
    if (!image) {
      try {
        localPath = window.fileTools?.getPathForFile(file) ?? "";
      } catch {
        localPath = "";
      }
    }
    const needsLocalPath = !image && hasDesktopBridge && !localPath;
    return {
      id: createId(),
      name: file.name || "未命名文件",
      size: file.size,
      isImage: image,
      previewUrl: image ? URL.createObjectURL(file) : undefined,
      // 图片直接作为 data URL 提交；桌面端文件只保留本地路径，不上传。
      uploadStatus: image || localPath ? "ready" : needsLocalPath ? "error" : "uploading",
      localPath: localPath || undefined,
      uploadError: needsLocalPath ? "无法读取本地文件路径，请从本机重新选择" : undefined,
      file,
    };
  });
}

/** 上传单个非图片附件；桌面端有本地路径时直接标记 ready，不访问服务器。 */
export async function uploadComposerAttachment(
  item: ComposerAttachment,
): Promise<ComposerAttachment> {
  if (item.isImage) return item;
  if (item.localPath) {
    item.uploadStatus = "ready";
    item.uploadError = undefined;
    return item;
  }
  if (typeof window !== "undefined" && window.fileTools) {
    item.uploadStatus = "error";
    item.uploadError = "桌面端附件必须使用本地路径，不能上传到服务器";
    return item;
  }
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

/** 本地文件引用：只提交路径/元数据，不提交文件正文。 */
export interface ComposerLocalFile {
  name: string;
  path: string;
  size: number;
  extension: string;
}

export function collectAttachmentLocalFiles(
  items: ComposerAttachment[],
): ComposerLocalFile[] {
  const files: ComposerLocalFile[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (item.isImage || item.uploadStatus !== "ready") continue;
    const path = item.localPath?.trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    files.push({
      name: item.name,
      path,
      size: item.size,
      extension: item.name.split(".").pop()?.toLowerCase() ?? "",
    });
    if (files.length >= MAX_COMPOSER_ATTACHMENTS) break;
  }
  return files;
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

/** 把图片附件转换成后端可识别的 data URL（上限与输入框一致） */
export async function resolveAttachmentImages(
  items: ComposerAttachment[],
): Promise<string[]> {
  const results = await Promise.all(
    items
      .filter((item) => item.isImage)
      .map(async (item) => {
        if (item.dataUrl) return item.dataUrl;
        if (!item.file) return null;
        try {
          const dataUrl = await fileToDataUrl(item.file);
          item.dataUrl = dataUrl;
          return dataUrl;
        } catch {
          // 单张图片读取失败时跳过，不影响其余附件发送。
          return null;
        }
      }),
  );
  return results
    .filter((value): value is string => value !== null)
    .slice(0, MAX_COMPOSER_ATTACHMENTS);
}
