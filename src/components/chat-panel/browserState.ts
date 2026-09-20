/**
 * 侧边栏浏览器的会话内状态缓存。
 *
 * 按对话 uuid 缓存"侧边栏是否打开 + 当前 URL"，仅存于内存：
 * - 切换对话后返回：恢复该对话之前的侧边栏状态（打开/关闭、当前页面）
 * - 关闭并重新打开应用：模块内存清空，自动回到默认关闭状态
 */

export interface ChatBrowserState {
  /** 侧边栏是否打开 */
  open: boolean
  /** 当前访问的 URL */
  url: string
}

const browserStateByConversation = new Map<string, ChatBrowserState>()

export function getBrowserState(uuid: string): ChatBrowserState {
  return browserStateByConversation.get(uuid) ?? { open: false, url: '' }
}

export function saveBrowserState(uuid: string, state: ChatBrowserState): void {
  browserStateByConversation.set(uuid, state)
}

export function removeBrowserState(uuid: string): void {
  browserStateByConversation.delete(uuid)
}
