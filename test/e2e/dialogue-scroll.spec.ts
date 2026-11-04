import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * 发送消息后滚动容器应强制置底（即使发送前用户滚到了上面）。
 * 前置：`pnpm dev` 或 `pnpm exec vite preview --port 5173` 已在 5173 提供页面。
 */

const UUID = 'dialogue-scroll-uuid'
const BASE_URL = process.env.DIALOGUE_WEB_URL || 'http://127.0.0.1:5173'

function json(route: Route, data: unknown, status = 200) {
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

function sse(route: Route, events: Array<[string, unknown]>) {
  const body = events
    .map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n`)
    .join('\n')
  return route.fulfill({ status: 200, contentType: 'text/event-stream', body })
}

const historyMessages = Array.from({ length: 30 }, (_, index) => ({
  id: 100 + index,
  role: index % 2 === 0 ? 'user' : 'assistant',
  content: `历史消息 ${index}：${'这是一段用来撑高滚动区域的内容。'.repeat(3)}`,
  created_at: new Date(Date.now() - (30 - index) * 60_000).toISOString(),
  msg_type: 'text',
}))

async function metrics(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('.dialogue-timeline') as HTMLElement | null
    if (!el) return { top: 0, max: 0 }
    return { top: el.scrollTop, max: el.scrollHeight - el.clientHeight }
  })
}

test('发送消息后自动滚动到底部', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })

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

  const conversation = {
    id: 1,
    uuid: UUID,
    agent_id: 108,
    text_model: 'test-model',
    title: '滚动测试会话',
    last_message_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    unread_count: 0,
    conv_type: 1,
  }

  await page.route('**/Api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^\/Api/, '')

    if (path === '/client/conversations') {
      return json(route, {
        data: [conversation],
        iTotalRecords: 1,
        iTotalDisplayRecords: 1,
        page: 1,
        pageSize: 200,
      })
    }
    if (path === `/client/conversations/${UUID}/messages`) {
      return json(route, {
        conversation_id: UUID,
        agent_id: 108,
        agent: { name: '角色', icon: '' },
        title: '滚动测试会话',
        text_model: 'test-model',
        messages: historyMessages,
        has_more: false,
        next_before_id: null,
        total_messages: historyMessages.length,
        limit: 50,
      })
    }
    if (path === '/client/chat') {
      // 保持生成态，确保测试观察的是发送后的滚动，而不是回复结束后的状态
      await new Promise((resolve) => setTimeout(resolve, 1500))
      return sse(route, [
        ['start', { conversation_id: UUID }],
        ['chunk', { content: '收到。', message_index: 0 }],
        ['done', {}],
      ])
    }

    return json(route, null)
  })

  await page.goto(`http://127.0.0.1:5173/#/dialogue?uuid=${UUID}`)
  const input = page.locator('[data-slot="dialogue-composer-input"]')
  await expect(input).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(800)

  // 先滚到最上面，模拟用户不在底部时发送
  await page.evaluate(() => {
    const el = document.querySelector('.dialogue-timeline') as HTMLElement | null
    if (el) el.scrollTop = 0
  })
  await page.waitForTimeout(300)
  const before = await metrics(page)
  expect(before.top).toBeLessThan(120)

  await input.fill('发送后应该回到最底部')
  await page.locator('[data-slot="dialogue-send-button"]').click()
  await page.waitForTimeout(700)

  const after = await metrics(page)
  expect(after.max).toBeGreaterThan(200)
  expect(after.top).toBeGreaterThanOrEqual(after.max - 8)
})
