import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * 用户消息的复制 / 编辑。
 *
 * 前置：`pnpm dev` 或 `pnpm exec vite preview --port 5173` 已在 5173 提供页面。
 * 接口 mock 约定与 dialogue-boundary.spec.ts 相同：响应体不要带 code 字段。
 */

const UUID = 'dialogue-edit-uuid'
const USER_MESSAGE_ID = 501

const conversation = {
  id: 1,
  uuid: UUID,
  agent_id: 108,
  text_model: 'test-model',
  title: '编辑测试会话',
  last_message_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  unread_count: 0,
  conv_type: 1,
}

const historyMessages = [
  {
    id: USER_MESSAGE_ID,
    role: 'user',
    content: '原始问题',
    created_at: new Date().toISOString(),
    msg_type: 'text',
  },
  {
    id: 502,
    role: 'assistant',
    content: '旧回复',
    created_at: new Date().toISOString(),
    msg_type: 'text',
  },
]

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
  await expect(page.locator('[role="log"]')).toBeVisible()
}

test('编辑用户消息会更新内容、删除旧回复并重新生成', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1280, height: 900 })

  let editedPath = ''
  let editedBody: Record<string, unknown> | null = null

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
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/Api/, '')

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
        title: '编辑测试会话',
        text_model: 'test-model',
        messages: historyMessages,
        has_more: false,
        next_before_id: null,
        total_messages: historyMessages.length,
        limit: 50,
      })
    }
    if (
      request.method() === 'PUT' &&
      path === `/client/conversations/${UUID}/messages/${USER_MESSAGE_ID}`
    ) {
      editedPath = path
      editedBody = (request.postDataJSON() ?? {}) as Record<string, unknown>
      return sse(route, [
        ['start', { conversation_id: UUID }],
        ['chunk', { content: '这是编辑后的新回复。', message_index: 0 }],
        ['done', {}],
      ])
    }

    return json(route, null)
  })

  await openDialogue(page)

  await page.getByText('原始问题', { exact: true }).hover()
  await page.locator('[aria-label="编辑消息"]').click()

  const editor = page.locator('textarea[placeholder="编辑消息…"]')
  await expect(editor).toBeVisible()
  await editor.fill('编辑后的提问')
  await page.getByRole('button', { name: '保存并重新生成' }).click()

  const log = page.locator('[role="log"]')
  await expect(log.getByText('编辑后的提问', { exact: true })).toBeVisible()
  await expect(log.getByText('这是编辑后的新回复。')).toBeVisible({ timeout: 15_000 })
  await expect(log.getByText('旧回复')).toHaveCount(0)

  expect(editedPath).toContain(`/messages/${USER_MESSAGE_ID}`)
  expect(editedBody?.content).toBe('编辑后的提问')

  // 复制：编辑后的用户消息仍然可以复制
  await log.getByText('编辑后的提问', { exact: true }).hover()
  await page.locator('[aria-label="复制消息"]').click()
  const clipboard = await page.evaluate(() => navigator.clipboard.readText())
  expect(clipboard).toBe('编辑后的提问')
})
