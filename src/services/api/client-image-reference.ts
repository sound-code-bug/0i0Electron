/**
 * 客户端：图片生成参考图素材库（只读）。
 *
 * 对应后端公开路由 GET /api/v1/client/image-reference-assets?type=xxx，
 * 只返回 status=1 的启用项，无需登录。
 */
import { get } from "@/utils/request";
import type { ApiResp } from "./client-characters";

/** 参考图维度，与后端 ImageReferenceAsset::TYPES 一致 */
export type ClientImageReferenceType =
  | "face"
  | "character"
  | "action"
  | "expression"
  | "hair"
  | "garment"
  | "body"
  | "scene"
  | "lighting"
  | "props"
  | "furniture";

export interface ClientImageReferenceAsset {
  id: number;
  type: ClientImageReferenceType;
  title: string;
  /** 相对路径，如 attach/reference/face/xxx.webp */
  image: string;
  thumb: string;
  sort: number;
  /**
   * 图片原始提示词，可能为空。
   * 仅作参考说明展示，不参与生成提示词拼装（生成时用维度约束 + 用户描述）。
   */
  prompt?: string;
}

/** 按维度读取素材库图片；不传 type 则返回全部（按后台排序） */
export function getClientImageReferences(
  type?: ClientImageReferenceType,
): Promise<ApiResp<ClientImageReferenceAsset[]>> {
  return get<ApiResp<ClientImageReferenceAsset[]>>(
    "/client/image-reference-assets",
    type ? { type } : {},
    // 公开接口（见文件头）：skipAuth 避免游客 401 / 登录失效锁存短路
    { skipAuth: true, skipErrorToast: true, repeatable: true },
  );
}

/** 各维度可用素材数量（只统计启用项），供侧栏导航展示 */
export function getClientImageReferenceCounts(): Promise<
  ApiResp<Partial<Record<ClientImageReferenceType, number>>>
> {
  return get<ApiResp<Partial<Record<ClientImageReferenceType, number>>>>(
    "/client/image-reference-assets/stats",
    {},
    { skipAuth: true, skipErrorToast: true, repeatable: true },
  );
}
