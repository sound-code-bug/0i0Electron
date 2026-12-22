import { useEffect, useRef, useState } from 'react'

import {
  getAgentCapabilities,
  type AgentCapabilities,
} from '@/services/api/client-chat'
import { getClientToken } from '@/services/api'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'
import { conversationModelKey, useConversationModel } from '@/stores/modelStore'

/**
 * 当前角色模型的四项能力开关（后台「能力与提示词」里配置）。
 *
 * 未拿到结果之前一律按“全部可用”处理：能力接口失败时宁可多给入口，
 * 也不要因为一次网络抖动把图片上传和工具全关掉——真正的收口在服务端，
 * 模型关闭的能力即使客户端漏判也不会生效。
 */
export interface ModelCapabilities {
  /** 支持工具调用：关闭后不再下发任何工具 */
  functionCall: boolean
  /** 支持图片识别：关闭后输入框不允许上传图片 */
  vision: boolean
  /** 支持输出思考：关闭后隐藏思考开关，也不请求思考 */
  reasoning: boolean
  /** 联网查询：关闭后完全不可联网检索 */
  webSearch: boolean
  /** 是否已经从后端拿到真实值（false 表示仍在用兜底值） */
  loaded: boolean
}

const PERMISSIVE: ModelCapabilities = {
  functionCall: true,
  vision: true,
  reasoning: true,
  webSearch: true,
  loaded: false,
}

/**
 * 接口失败或没有结果时使用的兜底：能力按全开处理，但必须标记为已加载，
 * 否则发送流程会一直等待一个永远不会变成 true 的 loaded。
 */
const PERMISSIVE_READY: ModelCapabilities = {
  ...PERMISSIVE,
  loaded: true,
}

function toState(capabilities: AgentCapabilities): ModelCapabilities {
  return {
    functionCall: capabilities.function_call,
    vision: capabilities.vision,
    reasoning: capabilities.reasoning,
    webSearch: capabilities.web_search,
    loaded: true,
  }
}

/**
 * @param agentId 当前角色 ID，会话尚未创建时靠它兜底
 * @param conversationUuid 当前会话 uuid，有值时以会话绑定的角色为准
 */
export function useModelCapabilities(
  agentId?: number,
  conversationUuid?: string,
): ModelCapabilities {
  const [state, setState] = useState<ModelCapabilities>(PERMISSIVE)
  const isLoggedIn = useAuthStore(selectIsLoggedIn)
  // 角色/会话切换后旧请求的结果要丢弃，避免 A 模型的开关套到 B 模型上。
  const requestKeyRef = useRef('')
  /*
   * 换了模型，能力开关也跟着变（自建模型可能没视觉、没工具）。
   * 把它并进 effect 依赖：切模型时重新取一次，避免选中新模型后
   * 图片上传、工具入口还按旧模型的开关显示。
   *
   * 群聊按成员各存一份（uuid::agentId），先看成员那一份，再看整会话那一份。
   */
  const memberSelection = useConversationModel(
    conversationUuid && agentId ? `${conversationUuid}::${agentId}` : '',
  )
  const conversationSelection = useConversationModel(
    conversationModelKey(conversationUuid, agentId),
  )
  const modelSelection = memberSelection ?? conversationSelection
  const selectionKey = modelSelection
    ? `${modelSelection.kind}:${modelSelection.id}`
    : 'default'
  const currentKey = `${conversationUuid ?? ''}:${agentId ?? ''}:${selectionKey}`
  const activeKeyRef = useRef(currentKey)
  activeKeyRef.current = currentKey
  const latestKeyRef = useRef(currentKey)
  latestKeyRef.current = currentKey

  useEffect(() => {
    const key = currentKey
    requestKeyRef.current = key
    const isCurrent = () => requestKeyRef.current === key && latestKeyRef.current === key
    const isLoggedInNow = useAuthStore.getState().isLoggedIn
    // 能力配置来自需要 customerAuth 的接口：未登录时不发无效请求，
    // 登录态变化后 effect 会重跑并自动补取真实配置。
    if ((!conversationUuid && !agentId) || !isLoggedInNow || !getClientToken()) {
      if (isCurrent()) setState(PERMISSIVE)
      return
    }

    let cancelled = false
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        await useAuthStore.getState().fetchUserInfo().catch(() => {})
        if (cancelled || !isCurrent()) return
        const capabilities = await getAgentCapabilities(
          conversationUuid,
          agentId,
          // 自建模型的能力挂在模型记录上，按 id 取，不需要 Key
          modelSelection?.kind === 'platform' ? undefined : modelSelection?.remoteModelId,
        )
        if (!cancelled && isCurrent()) {
          setState(capabilities ? toState(capabilities) : PERMISSIVE_READY)
        }
      } catch {
        // 能力拿不到不能拖死发送：按全开兜底并结束等待。
        if (!cancelled && isCurrent()) setState(PERMISSIVE_READY)
      }
    }
    void refresh()
    const onVisibility = () => void refresh()
    window.addEventListener('focus', onVisibility)
    document.addEventListener('visibilitychange', onVisibility)
    const onReady = (event: Event) => {
      if ((event as CustomEvent).detail?.agentId === agentId) void refresh()
    }
    window.addEventListener('client-capabilities-refresh', onReady)

    return () => {
      cancelled = true
      window.removeEventListener('focus', onVisibility)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('client-capabilities-refresh', onReady)
    }
  }, [agentId, conversationUuid, isLoggedIn, selectionKey])

  return state
}
