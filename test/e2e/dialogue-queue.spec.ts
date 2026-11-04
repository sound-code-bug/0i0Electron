import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * 生成中消息排队。
 *
 * 前置：`pnpm dev` 或 `pnpm exec vite preview --port 5173` 已在 5173 提供页面。
 */

const UUID = 'dialogue-queue-uuid'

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

async function openDialogue(page: Page) {
  await page.goto(`http://127.0.0.1:5173/#/dialogue?uuid=${UUID}`)
  await expect(page.locator('[data-slot="dialogue-composer-input"]')).toBeVisible({
    timeout: 20_000,
  })
  await expect(page.locator('[role="log"]')).toHaveCount(1)
}

test('生成中的消息进入队列，展开可见内容，完成后自动发送', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })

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

  let chatCount = 0
  const chatBodies: Array<Record<string, unknown>> = []
  const conversation = {
    id: 1,
    uuid: UUID,
    agent_id: 108,
    text_model: 'test-model',
    title: '排队测试会话',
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
        title: '排队测试会话',
        text_model: 'test-model',
        messages: [],
        has_more: false,
        next_before_id: null,
        total_messages: 0,
        limit: 50,
      })
    }
    if (path === '/client/chat') {
      const index = (chatCount += 1)
      chatBodies.push((request.postDataJSON() ?? {}) as Record<string, unknown>)
      if (index === 1) {
        // 第一条保持生成中，给第二条留出排队时间
        await new Promise((resolve) => setTimeout(resolve, 3500))
      }
      return sse(route, [
        ['start', { conversation_id: UUID }],
        [
          'chunk',
          {
            content: index === 1 ? '第一条回复。' : '第二条回复。',
            message_index: 0,
          },
        ],
        ['done', {}],
      ])
    }

    return json(route, null)
  })

  await openDialogue(page)

  const input = page.locator('[data-slot="dialogue-composer-input"]')
  await input.fill('第一条')
  await page.locator('[data-slot="dialogue-send-button"]').click()

  // 生成中再发一条：应进入队列而不是被拦截
  await page.waitForTimeout(600)
  await input.fill('第二条')
  await input.press('Enter')

  const queue = page.locator('[data-slot="queued-messages"]')
  await expect(queue).toBeVisible()
  await expect(queue).toContainText('1 条排队消息')

  // 点击展开，能看到排队内容
  await queue.locator('button').first().click()
  await expect(queue.getByText('第二条', { exact: true })).toBeVisible()

  await expect(page.getByText('第一条回复。')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('第二条回复。')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('第二条', { exact: true }).last()).toBeVisible()

  await expect(queue).toHaveCount(0)
  expect(chatCount).toBeGreaterThanOrEqual(2)
  expect(chatBodies[1]?.message).toBe('第二条')
})
