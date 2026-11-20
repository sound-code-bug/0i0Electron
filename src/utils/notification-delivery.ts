const deliveredNotificationIds = new Set<string>()
const MAX_DELIVERY_KEYS = 300

/** WebSocket 与轮询可能同时看到同一条通知，只允许本机提示一次。 */
export function claimNotificationDelivery(id: string): boolean {
  if (!id || deliveredNotificationIds.has(id)) return false
  deliveredNotificationIds.add(id)
  if (deliveredNotificationIds.size > MAX_DELIVERY_KEYS) {
    const oldest = deliveredNotificationIds.values().next().value
    if (oldest) deliveredNotificationIds.delete(oldest)
  }
  return true
}
