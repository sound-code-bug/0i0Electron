import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getConversationState,
  type DialoguePersonaState,
} from '@/services/api/client-chat'
import { getAgentMemories } from '@/services/api/client-settings'
import { setConversationOutfit } from '@/services/conversation-outfit'
import type { LocalMemoryNote } from '@/types/memory-notes'

const EMPTY_PERSONA: DialoguePersonaState = {
  version: 0,
  stage: '初识',
  familiarity: 0,
  trust: 0,
  mood: '平静',
  traits: [],
  communication_style: [],
  recent_reflection: '',
  conversation_summary: '',
  turns_reflected: 0,
}

/** 虚拟生命只补充动态心情/场景，关系阶段与关系分值必须来自同一关系快照。 */
export function mergePersonaWithLifeSnapshot(
  persona: DialoguePersonaState,
  life?: { mood?: string; scene?: string; stage?: string } | null,
): DialoguePersonaState {
  if (!life) return persona;
  return {
    ...persona,
    mood: life.mood || persona.mood,
    scene: life.scene || persona.scene,
  };
}

const PERSONA_STATE_MARKER =
  /<!--\s*0i0-persona-state:([\s\S]*?)-->/i

/**
 * 上一次写进本地记忆库的关系快照签名。
 *
 * 以前每次载入人设都会重写一遍 relationship_state.md，并连带重建索引，
 * 内容一个字没变也写：磁盘一直在动，文件改动卡片也会把它们算成「模型编辑」。
 * 内容相同就不再落盘。
 */
const lastSavedPersonaSignatures = new Map<string, string>()

function normalizePersonaState(
  value: unknown,
): DialoguePersonaState {
  if (!value || typeof value !== 'object') return EMPTY_PERSONA
  const state = value as Partial<DialoguePersonaState>
  return {
    ...EMPTY_PERSONA,
    ...state,
    version: Number(state.version) || 0,
    familiarity: Math.max(0, Math.min(100, Number(state.familiarity) || 0)),
    trust: Math.max(0, Math.min(100, Number(state.trust) || 0)),
    traits: Array.isArray(state.traits)
      ? state.traits.filter((item): item is string => typeof item === 'string')
      : [],
    communication_style: Array.isArray(state.communication_style)
      ? state.communication_style.filter(
          (item): item is string => typeof item === 'string',
        )
      : [],
    turns_reflected: Number(state.turns_reflected) || 0,
  }
}

function readLocalPersonaNote(
  note: LocalMemoryNote | undefined,
): DialoguePersonaState | null {
  if (!note) return null
  const match = PERSONA_STATE_MARKER.exec(note.content)
  if (!match) return null
  try {
    return normalizePersonaState(JSON.parse(match[1]))
  } catch {
    return null
  }
}

export function useDialoguePersona(
  conversationId: string,
  agentId: number | undefined,
  agentName: string | undefined,
  isSending: boolean,
) {
  const [personaSnapshot, setPersonaSnapshot] = useState<{
    key: string
    persona: DialoguePersonaState
  }>({ key: '', persona: EMPTY_PERSONA })
  const [loadingKey, setLoadingKey] = useState('')
  const wasSendingRef = useRef(false)
  const requestSequenceRef = useRef(0)
  const latestRequestByKeyRef = useRef(new Map<string, number>())
  const personaCacheRef = useRef(new Map<string, DialoguePersonaState>())
  const agentNameRef = useRef(agentName)
  agentNameRef.current = agentName
  const currentKey =
    conversationId && agentId ? `${conversationId}:${agentId}` : ''
  const currentKeyRef = useRef(currentKey)
  currentKeyRef.current = currentKey

  const refresh = useCallback(async (id: string, currentAgentId?: number) => {
    if (!id || !currentAgentId) return
    const requestKey = `${id}:${currentAgentId}`
    const requestId = requestSequenceRef.current + 1
    requestSequenceRef.current = requestId
    latestRequestByKeyRef.current.set(requestKey, requestId)
    const isLatestRequest = () =>
      latestRequestByKeyRef.current.get(requestKey) === requestId
    const requestAgentName = agentNameRef.current
    if (currentKeyRef.current === requestKey) setLoadingKey(requestKey)

    const commit = (nextPersona: DialoguePersonaState) => {
      if (!isLatestRequest()) return
      personaCacheRef.current.set(requestKey, nextPersona)
      if (currentKeyRef.current === requestKey) {
        setPersonaSnapshot({ key: requestKey, persona: nextPersona })
      }
    }

    try {
      const localResult = await window.memoryNotes?.list()
      if (!isLatestRequest()) return
      const localNote = localResult?.ok
        ? localResult.data.find(
            (note) =>
              note.agentId === currentAgentId &&
              note.memoryKey === 'relationship_state',
          )
        : undefined
      const localPersona = readLocalPersonaNote(localNote)
      if (localPersona) commit(localPersona)

      const memoryResponse = await getAgentMemories({
        agentId: currentAgentId,
        pageSize: 200,
      })
      if (!isLatestRequest()) return
      const relationshipMemory = memoryResponse.data?.items?.find(
        (item) =>
          item.memoryKey === 'relationship_state' &&
          item.metadata &&
          typeof item.metadata.state === 'object' &&
          item.metadata.state !== null,
      )
      if (relationshipMemory?.metadata?.state) {
        const nextPersona = normalizePersonaState(
          relationshipMemory.metadata.state,
        )
        commit(nextPersona)
        if (window.memoryNotes) {
          const saveKey = `${currentAgentId}/relationship_state.md`
          const content =
            relationshipMemory.content
            + '\n\n<!-- 0i0-persona-state:'
            + JSON.stringify(nextPersona)
            + ' -->'
          const signature = content
          if (lastSavedPersonaSignatures.get(saveKey) !== signature) {
            lastSavedPersonaSignatures.set(saveKey, signature)
            void window.memoryNotes.save({
              localId: saveKey,
              memoryKey: 'relationship_state',
              title: `${requestAgentName || relationshipMemory.agentName || '角色'} · 关系成长`,
              content,
              tags: ['relationship', 'relationship_state', '0i0'],
              agentId: currentAgentId,
              agentName:
                requestAgentName || relationshipMemory.agentName || '角色',
              importance: 5,
            })
          }
        }
        // 不在这里 return：会话状态里的 mood 会被脑区（杏仁核）更新，
        // 继续读 stateResponse 才能拿到本轮最新的心情。
      }

      // 兼容尚未生成关系记忆的旧会话。
      const stateResponse = await getConversationState(id)
      if (!isLatestRequest()) return
      if (stateResponse.status === 200 && stateResponse.data?.persona_state) {
        commit(normalizePersonaState(stateResponse.data.persona_state))
      }
      // 会话里记着的「当前穿着」，进会话就恢复，避免换装后又退回旧记忆
      if (stateResponse.status === 200) {
        setConversationOutfit(id, stateResponse.data?.outfit_state ?? null)
      }
    } catch {
      // 成长状态是增强信息，失败不影响对话。
    } finally {
      if (isLatestRequest()) {
        setLoadingKey((current) =>
          current === requestKey ? '' : current,
        )
      }
    }
  }, [])

  useEffect(() => {
    if (!conversationId || !agentId) {
      setLoadingKey('')
      return
    }
    void refresh(conversationId, agentId)
  }, [agentId, conversationId, refresh])

  useEffect(() => {
    const wasSending = wasSendingRef.current
    wasSendingRef.current = isSending
    if (!conversationId || !agentId || !wasSending || isSending) return

    // afterResponse 中的角色成长反思可能晚于 done，分两次刷新覆盖慢模型。
    const first = window.setTimeout(
      () => void refresh(conversationId, agentId),
      3500,
    )
    const second = window.setTimeout(
      () => void refresh(conversationId, agentId),
      12000,
    )
    const third = window.setTimeout(
      () => void refresh(conversationId, agentId),
      30000,
    )
    return () => {
      window.clearTimeout(first)
      window.clearTimeout(second)
      window.clearTimeout(third)
    }
  }, [agentId, conversationId, isSending])

  const persona =
    personaSnapshot.key === currentKey
      ? personaSnapshot.persona
      : personaCacheRef.current.get(currentKey) ?? EMPTY_PERSONA

  return {
    persona,
    loading: Boolean(currentKey && loadingKey === currentKey),
    refresh,
  }
}
