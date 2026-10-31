/**
 * 本地记忆上下文：由 Electron 主进程只读取索引和最近三条正文。
 * 浏览器环境或 IPC 失败时不注入，不影响正常对话。
 */
export async function loadLocalMemoryContext(): Promise<string> {
  if (typeof window === 'undefined' || !window.memoryNotes?.context) {
    return ''
  }
  try {
    const result = await window.memoryNotes.context()
    return result.ok ? result.data.prompt.trim() : ''
  } catch {
    return ''
  }
}
