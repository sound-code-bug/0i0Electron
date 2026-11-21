import { attachUrl } from '@/utils/attach'

/**
 * 模型生成图片的本地落盘。
 *
 * 出图接口只返回一个 URL，图存在服务端；模型下一次想「再看看这张图」时
 * 拿不到像素，只能凭记忆描述。这里把生成结果同时写一份到客户端安装目录的
 * images/YYYYMMDD/（主进程 data-export:save destination=images），
 * 工具结果里带上 local_path / local_dir，模型之后可以直接用
 * desktop_read_file 把这张图重新读成多模态图片。
 */

export interface StoredGeneratedImage {
  ok: boolean
  /** 本地绝对路径，例如 H:\0i0\0i0Electron\images\20261119\image-xxx.png */
  path?: string
  /** 所在目录，例如 H:\0i0\0i0Electron\images\20261119 */
  dir?: string
  error?: string
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'])

function stamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('')
}

/** 文件名只保留可用扩展名，其余用时间戳 + 随机后缀，避免中文/重名问题。 */
export function generatedImageFileName(url: string, fallback?: string): string {
  const preferred = fallback?.trim()
  if (preferred && /\.[a-z0-9]{2,5}$/i.test(preferred)) {
    return preferred
  }
  const pathname = String(url).split('?')[0]?.split('#')[0] ?? ''
  const remote = pathname.split('/').pop()?.trim() ?? ''
  const extension = remote.split('.').pop()?.toLowerCase() ?? ''
  const suffix = IMAGE_EXTENSIONS.has(extension) ? extension : 'png'
  const random = Math.random().toString(16).slice(2, 6)
  return `image-${stamp()}-${random}.${suffix}`
}

/**
 * 把生成结果里的图片写到安装目录 images/YYYYMMDD/。
 *
 * 字节由主进程自己抓取（net.fetch）：渲染层直接 fetch 图片会受 CORS 和
 * 鉴权头限制，主进程拿到的就是当前会话已登录的响应。
 * 保存失败不影响出图本身：气泡仍显示远程地址，只是结果里不带 local_path。
 */
/**
 * 主进程下载图片需要绝对地址；渲染层的 attachUrl() 在没配附件服务时
 * 会返回 `/attach/...` 这种相对路径，直接传给主进程会拿到空内容
 * （工具结果里的 local_error: 导出内容为空）。
 */
function absoluteForDownload(source: string): string {
  if (!source) return source
  if (/^(https?:|file:|data:|blob:)/i.test(source)) return source
  const base = (import.meta.env.VITE_ATTACH_BASE_URL || import.meta.env.VITE_API_BASE_URL || '').trim()
  if (!base) return source
  try {
    return new URL(source.startsWith('/') ? source : `/${source}`, base).toString()
  } catch {
    return source
  }
}

export async function saveGeneratedImageLocally(
  imageUrl: string,
  fileName?: string,
): Promise<StoredGeneratedImage> {
  const bridge =
    typeof window !== 'undefined' ? window.dataExport : undefined
  if (!bridge) {
    return { ok: false, error: '本地保存仅在桌面客户端可用' }
  }
  const source = absoluteForDownload(attachUrl(String(imageUrl ?? '').trim()))
  if (!source) {
    return { ok: false, error: '图片地址为空' }
  }

  try {
    const saved = await bridge.save({
      fileName: generatedImageFileName(source, fileName),
      url: source,
      destination: 'images',
    })
    if (!saved.ok || !saved.path) {
      return { ok: false, error: saved.error || '保存失败' }
    }
    return {
      ok: true,
      path: saved.path,
      dir: saved.dir || saved.path.replace(/[\\/][^\\/]+$/, ''),
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
