/**
 * 渲染端工作区地图采集：通过桌面工具通道向主进程要一份「静态说明 + 顶层概览」。
 * 只在 Electron 下可用；带短缓存，避免每轮工具续跑都重扫一遍磁盘。
 */
export interface WorkspaceMapContext {
  text: string
}

let cached: { at: number; value: WorkspaceMapContext } | null = null
const CACHE_MS = 5 * 60 * 1000

export async function collectWorkspaceMap(): Promise<WorkspaceMapContext | undefined> {
  if (typeof window === 'undefined' || !window.desktopTools) return undefined
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value
  try {
    const result = await window.desktopTools.tool('desktop_workspace_map', {})
    const raw = result?.data as { text?: unknown } | undefined
    const text = typeof raw?.text === 'string' ? raw.text.trim() : ''
    if (!result?.ok || !text) return cached?.value
    cached = { at: Date.now(), value: { text } }
    return cached.value
  } catch {
    return cached?.value
  }
}
