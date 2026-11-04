import { expect, test, type Page, type Route } from '@playwright/test'

/**
 * 对话页异常路径测试（不消耗真实额度）。
 *
 * 前置：`pnpm exec vite preview --port 5173` 或 `pnpm dev` 已在 5173 提供页面。
 *
 * 接口约定（踩过的坑，别改回去）：
 * - 响应体不要带 `code` 字段。响应拦截器只在带 code 时解包 data，
 *   这里的 mock 需要原样透传，调用方按 res.data.xxx 读取。
 * - 会话列表的 data 里再套一层分页：{ data: [...], iTotalRecords, ... }
 * - 消息历史的 data 是对象：{ conversation_id, messages: [...] }
 */

const UUID = 'dialogue-boundary-uuid'
const OUTPUT_DIR = 'test-results/dialogue-boundary'

type ChatPlan =
  | { kind: 'ok'; chunks: string[] }
  | { kind: 'stream-error'; chunks: string[] }
  | { kind: 'empty' }
  | { kind: 'http-500' }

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

const conversation = {
  id: 1,
  uuid: UUID,
  agent_id: 108,
  text_model: 'test-model',
  title: '边界测试会话',
  last_message_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  unread_count: 0,
  conv_type: 1,
}

async function prepare(page: Page, plan: ChatPlan) {
  const stats = { chatCount: 0 }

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
        data: [conversation],
        iTotalRecords: 1,
        iTotalDisplayRecords: 1,
        page: 1,
        pageSize: 200,
      })
    }
    if (/^\/client\/conversations\/[^/]+\/messages$/.test(path)) {
      return json(route, {
        conversation_id: UUID,
        agent_id: 108,
        agent: { name: '角色', icon: '' },
        title: '边界测试会话',
        text_model: 'test-model',
        messages: [],
        has_more: false,
        next_before_id: null,
        total_messages: 0,
        limit: 50,
      })
    }
    if (path === '/client/conversations/start') {
      return json(route, conversation)
    }
    if (path === '/client/chat') {
      stats.chatCount += 1

      if (plan.kind === 'http-500') return json(route, null, 500)
      if (plan.kind === 'empty') return sse(route, [['done', {}]])
      if (plan.kind === 'stream-error') {
        return sse(route, [
          ['start', { conversation_id: UUID }],
          ['chunk', { content: plan.chunks[0] ?? '', message_index: 0 }],
          ['error', { message: 'mock stream error' }],
        ])
      }
      return sse(route, [
        ['start', { conversation_id: UUID }],
        ...plan.chunks.map(
          (content) => ['chunk', { content, message_index: 0 }] as [string, unknown],
        ),
        ['done', {}],
      ])
    }

    return json(route, null)
  })

  return stats
}

/** 用 data-slot 定位，避开右侧「身份描述」等同页其他 textarea */
function composer(page: Page) {
  return page.locator('[data-slot="dialogue-composer-input"]')
}

function sendButton(page: Page) {
  return page.locator('[data-slot="dialogue-send-button"]')
}

function messageLog(page: Page) {
  return page.locator('[role="log"]')
}

async function openDialogue(page: Page) {
  await page.goto(`http://127.0.0.1:5173/#/dialogue?uuid=${UUID}`)
  await expect(composer(page)).toBeVisible({ timeout: 20_000 })
  // 会话激活完成后再操作，否则 send() 会以「请先选择会话」提前返回
  await expect(messageLog(page)).toBeVisible()
}

async function sendMessage(page: Page, text: string) {
  await composer(page).fill(text)
  await sendButton(page).click()
}

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  return errors
}

test('A1 正常流式回复：分片拼接完整，无页面错误', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const errors = collectErrors(page)
  await prepare(page, { kind: 'ok', chunks: ['你好，', '我是测试回复。'] })

  await openDialogue(page)
  await sendMessage(page, '测试一下')

  await expect(page.getByText('我是测试回复。')).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: `${OUTPUT_DIR}/a1-stream-ok.png` })

  expect(errors).toEqual([])
})

test('A2 流中报错：已生成内容保留，之后还能继续发', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const errors = collectErrors(page)
  await prepare(page, { kind: 'stream-error', chunks: ['这条会断在半路'] })

  await openDialogue(page)
  await sendMessage(page, '触发中断')

  await expect(page.getByText('这条会断在半路')).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: `${OUTPUT_DIR}/a2-stream-error.png` })

  await composer(page).fill('中断之后还能发吗')
  await expect(composer(page)).toHaveValue('中断之后还能发吗')
  expect(errors).toEqual([])
})

test('A3 接口 500：不白屏，输入仍可用', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const errors = collectErrors(page)
  await prepare(page, { kind: 'http-500' })

  await openDialogue(page)
  await sendMessage(page, '这条会 500')
  await page.waitForTimeout(2000)

  await expect(composer(page)).toBeVisible()
  await composer(page).fill('失败后还能输入')
  await expect(composer(page)).toHaveValue('失败后还能输入')
  await page.screenshot({ path: `${OUTPUT_DIR}/a3-http-500.png` })

  expect(errors).toEqual([])
})

test('A4 空回复：不产生空气泡', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const errors = collectErrors(page)
  await prepare(page, { kind: 'empty' })

  await openDialogue(page)
  await sendMessage(page, '测试空回复')
  await page.waitForTimeout(2500)

  await expect(page.getByText('测试空回复')).toBeVisible()
  // 消息区里只应有用户这一条（时间分隔与消息同处一个包裹层）
  await expect(messageLog(page).locator('> div')).toHaveCount(1)
  await page.screenshot({ path: `${OUTPUT_DIR}/a4-empty.png` })

  expect(errors).toEqual([])
})

test('A5 超长回复：不撑破布局', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await prepare(page, {
    kind: 'ok',
    chunks: ['长文本开始。', '这是一段超长内容。'.repeat(800)],
  })

  await openDialogue(page)
  await sendMessage(page, '来一段超长的')

  await expect(page.getByText('长文本开始。')).toBeVisible({ timeout: 25_000 })

  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }))
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1)

  await page.screenshot({ path: `${OUTPUT_DIR}/a5-long-reply.png` })
})

test('A6 连点发送：不会重复发起对话请求', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const stats = await prepare(page, { kind: 'ok', chunks: ['收到。'] })

  await openDialogue(page)
  await composer(page).fill('连点测试')

  const button = sendButton(page)
  await button.click()
  await button.click({ force: true }).catch(() => undefined)

  await page.waitForTimeout(2000)
  expect(stats.chatCount).toBeLessThanOrEqual(1)
})
