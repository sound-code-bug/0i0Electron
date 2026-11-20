/** 当前聚焦展示的会话，用于判断通知是否真的会出现在用户眼前。 */
export function setActiveConversationUuid(uuid: string): void {
  ;(window as unknown as { __activeConversationUuid: string }).__activeConversationUuid =
    uuid
}

export function getActiveConversationUuid(): string {
  return (
    (window as unknown as { __activeConversationUuid?: string })
      .__activeConversationUuid ?? ''
  )
}
