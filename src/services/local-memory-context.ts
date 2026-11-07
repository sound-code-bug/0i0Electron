/**
 * 本地记忆上下文：由 Electron 主进程按当前消息检索相关记忆，
 * 只读取命中记忆的正文与一段相关索引。
 * 浏览器环境或 IPC 失败时不注入，不影响正常对话。
 */
export async function loadLocalMemoryContext(
  query = '',
): Promise<string> {
  if (typeof window === 'undefined' || !window.memoryNotes?.context) {
    return ''
  }
  try {
    const result = await window.memoryNotes.context(query)
    return result.ok ? result.data.prompt.trim() : ''
  } catch {
    return ''
  }
}
