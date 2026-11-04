import { test, type Route } from '@playwright/test'

/**
 * 临时调试脚本：把对话页的请求/响应/控制台/DOM 全部打到 stdout。
 * 用完可以删，不属于正式用例。
 */

const UUID = 'dialogue-debug-uuid'

function json(route: Route, data: unknown, status = 200) {
  // 关键：不要带 code 字段。响应拦截器只在 body 含 code 时才解包 data，
  // 这里保持 {status, info, data} 原样透传，调用方按 res.data.xxx 读取。
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({
      status: status === 200 ? 200 : status,
      info: status === 200 ? 'ok' : 'error',
      data,
    }),
  })
}

test('debug: 发一条消息，看请求和 DOM', async ({ page }) => {
  page.on('console', (m) => console.log(`[console:${m.type()}]`, m.text()))
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  page.on('request', (r) => {
    if (r.url().includes('/Api/')) console.log('[req]', r.method(), new URL(r.url()).pathname)
  })
  page.on('response', (r) => {
    if (r.url().includes('/Api/')) console.log('[res]', r.status(), new URL(r.url()).pathname)
  })

  await page.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem(
      'auth:session',
      JSON.stringify({
        state: { user: { token: 'test-token', _source: 'api' } },
        version: 0,
      }),
    )
    localStorage.setItem('haoka:client_token', 'test-token')
  })

  await page.route('**/Api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/Api/, '')

    if (path === '/client/conversations') {
      return json(route, {
        data: [
          {
            id: 1,
            uuid: UUID,
            agent_id: 108,
            text_model: 'test-model',
            title: '调试会话',
            last_message_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            unread_count: 0,
            conv_type: 1,
          },
        ],
        iTotalRecords: 1,
        iTotalDisplayRecords: 1,
        page: 1,
        pageSize: 200,
      })
    }
    if (path.endsWith('/messages')) {
      return json(route, {
        conversation_id: UUID,
        agent_id: 108,
        agent: { name: '角色', icon: '' },
        title: '调试会话',
        text_model: 'test-model',
        messages: [],
        has_more: false,
        next_before_id: null,
        total_messages: 0,
        limit: 50,
      })
    }
    if (path === '/client/chat') {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: [
          'event: start',
          `data: {"conversation_id":"${UUID}"}`,
          '',
          'event: chunk',
          'data: {"content":"你好，我是测试回复。","message_index":0}',
          '',
          'event: done',
          'data: {}',
          '',
        ].join('\n'),
      })
    }
    return json(route, null)
  })

  await page.goto(`http://127.0.0.1:5173/#/dialogue?uuid=${UUID}`)
  await page.waitForTimeout(1500)

  const input = page.locator('[data-slot="dialogue-composer-input"]')
  await input.fill('测试一下')
  console.log('[after fill] value =', await input.inputValue())
  console.log(
    '[send disabled]',
    await page.locator('[data-slot="dialogue-send-button"]').isDisabled(),
  )

  await page.locator('[data-slot="dialogue-send-button"]').click()
  await page.waitForTimeout(4000)

  const log = page.locator('[role="log"]')
  console.log('[log count]', await log.count())
  console.log('[log html]', (await log.innerHTML().catch(() => 'NONE')).slice(0, 1500))
  console.log(
    '[bubbles]',
    await page.locator('.bubble-row').count(),
  )

  await page.screenshot({
    path: 'test-results/debug/dialogue-debug.png',
    fullPage: true,
  })
})
