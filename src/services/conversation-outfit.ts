import type { ConversationOutfitState } from '@/services/api/client-chat'

import { updateConversationOutfit } from '@/services/api/client-chat'

/**
 * 当前会话里角色穿什么。
 *
 * 之前换装只活在当轮 prompt 里，生成完就丢，下一轮模型只能靠记忆猜，
 * 于是会出现「图里穿护士裙、嘴上说女仆装」。这里保存一份会话级状态：
 * 换装/自拍成功后由生图工具回写，之后随 client_context 回传给后端。
 */
const outfits = new Map<string, ConversationOutfitState>()

export function setConversationOutfit(
  uuid: string | null | undefined,
  state: ConversationOutfitState | null | undefined,
): void {
  if (!uuid) return
  if (!state || !String(state.description ?? '').trim()) {
    outfits.delete(uuid)
    return
  }
  outfits.set(uuid, {
    description: String(state.description).trim(),
    image_url: state.image_url ?? '',
    reference: state.reference ?? '',
    saved_at: state.saved_at ?? '',
    source: state.source ?? 'conversation',
  })
}

/** 给系统提示用的短文本：只要描述，不要图片地址 */
export function getConversationOutfitText(
  uuid: string | null | undefined,
): string {
  if (!uuid) return ''
  return outfits.get(uuid)?.description ?? ''
}

export function getConversationOutfit(
  uuid: string | null | undefined,
): ConversationOutfitState | null {
  if (!uuid) return null
  return outfits.get(uuid) ?? null
}

/**
 * 换装/自拍成功后调用：本地先记住，再回写后端。
 * 后端写失败不影响这一轮已经生成的图，只是下一轮会退回旧状态。
 */
export async function saveConversationOutfit(
  uuid: string | null | undefined,
  outfit: {
    description: string
    image_url?: string
    reference?: string
    source?: string
  },
): Promise<void> {
  if (!uuid) return
  const description = String(outfit.description ?? '').trim()
  if (!description) return

  setConversationOutfit(uuid, {
    description,
    image_url: outfit.image_url ?? '',
    reference: outfit.reference ?? '',
    source: outfit.source ?? 'conversation',
    saved_at: new Date().toISOString(),
  })

  try {
    const response = await updateConversationOutfit(uuid, {
      description,
      image_url: outfit.image_url,
      reference: outfit.reference,
      source: outfit.source ?? 'conversation',
    })
    if (response?.data) setConversationOutfit(uuid, response.data)
  } catch {
    /* 回写失败：本地状态仍然有效，下次换装会覆盖 */
  }
}
