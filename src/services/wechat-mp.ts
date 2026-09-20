/**
 * 公众号网页授权流程（获取微信昵称头像）。
 *
 * 桌面客户端：后端生成授权链接 → 客户端内浏览器打开 → 用户在微信内授权 →
 * 公众号回调保存昵称头像 → 前端轮询到回调地址后关闭弹窗并返回成功。
 */
import { getWechatMpAuthUrl } from '@/services/api/client-user'

/** 回调地址标识（后端 WechatMpController 保存成功后响应此地址） */
const CALLBACK_MARKER = '/wechat/mp-callback'
/** 授权等待上限：用户扫码/点授权 + 回调保存 */
const AUTH_TIMEOUT_MS = 180_000

/**
 * 打开公众号授权并等待完成。
 * 返回 true 表示授权回调已到达并保存成功；false 表示取消/超时/未配置。
 */
export async function openWechatMpAuthFlow(): Promise<boolean> {
  const bw = window.browserView
  if (!bw) return false

  const res = await getWechatMpAuthUrl().catch(() => null)
  if (!res || res.status !== 200 || !res.data?.url) return false

  const opened = await bw.openPopup(res.data.url).catch(() => ({ ok: false }))
  if (!opened.ok) return false

  const deadline = Date.now() + AUTH_TIMEOUT_MS
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500))
    try {
      const result = await bw.evalJs('location.href')
      const href = String(result?.data ?? '')
      if (href.includes(CALLBACK_MARKER)) {
        // 给后端响应一个展示窗口的时间，再关闭
        await new Promise((r) => setTimeout(r, 800))
        await bw.closePopup().catch(() => {})
        return true
      }
    } catch {
      // 弹窗尚未就绪或已被关闭，继续等待到超时
    }
  }

  await bw.closePopup().catch(() => {})
  return false
}
