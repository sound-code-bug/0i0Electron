/**
 * 复制图片到系统剪贴板 API（由 preload 暴露为 window.clipboardImage）。
 *
 * http(s)/file 图片传地址字符串，由主进程下载/读取（渲染层 fetch 远端
 * 图片会被 CORS 拦截）；data:/blob: 由渲染层 fetch 成 ArrayBuffer 后传入。
 */
export interface ClipboardImageResult {
  ok: boolean
  error?: string
}

export interface ClipboardImageApi {
  writeImage(source: string | ArrayBuffer): Promise<ClipboardImageResult>
}
