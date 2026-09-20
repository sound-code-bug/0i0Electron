/**
 * 客户端通用图片上传 API。
 *
 * 对应后端路由（需要 customerAuth token）：
 * - POST /client/upload   上传图片至服务器，返回可访问链接
 *
 * 响应格式：{ status, info, data: { path, url } }（status 为 HTTP 状态码，200 表示成功）。
 * 注意：后端返回 status/info/data 结构（无 code 字段），拦截器不解包，调用方直接读 res.data。
 */
import { upload } from '@/utils/request'

/** 图片上传响应 */
export interface UploadImageResponse {
  status: number
  info: string
  data: {
    /** 相对路径（前端可经 attachUrl 转为可访问地址） */
    path: string
    /** 完整链接（可直接用于 img.src） */
    url: string
  }
}

/** 上传图片至服务器并获取返回的链接 */
export function uploadClientImage(file: File | Blob): Promise<UploadImageResponse> {
  return upload('/client/upload', file, { fieldName: 'file' })
}
