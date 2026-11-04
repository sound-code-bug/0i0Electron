import { expect, test, type Page } from '@playwright/test'

/**
 * 真实 agent 多轮对话测试（会消耗真实额度，不要放进常规 CI）。
 *
 * 前置：
 *   1. `pnpm exec vite --config vite.e2e.config.ts`（带 /Api 代理，5174）
 *   2. 环境变量 DIALOGUE_TEST_TOKEN = 有效客户端 token
 *      可选 DIALOGUE_TEST_AGENT = agent_id（默认 672 = 大肥鱼）
 *
 * 流程：用 ?agent= 开一个**新会话**，在同一个对话里连续发多轮，
 * 记录每轮耗时、回复内容、console 错误，并把报告写到 test-results/live/。
 */

const TOKEN = process.env.DIALOGUE_TEST_TOKEN ?? ''
const AGENT_ID = process.env.DIALOGUE_TEST_AGENT ?? '672'
const BASE = 'http://127.0.0.1:5174'
const OUT = 'test-results/live'

test.skip(!TOKEN, '缺少 DIALOGUE_TEST_TOKEN')

function composer(page: Page) {
  return page.locator('[data-slot="dialogue-composer-input"]')
}

function sendButton(page: Page) {
  return page.locator('[data-slot="dialogue-send-button"]')
}

function messageLog(page: Page) {
  return page.locator('[role="log"]')
}

/** 打开一个新会话：?agent=<id> 会触发 startConversation */
async function openFreshConversation(page: Page) {
  await page.goto(`${BASE}/#/dialogue?agent=${AGENT_ID}`)
  await expect(composer(page)).toBeVisible({ timeout: 30_000 })
  await expect(messageLog(page)).toBeVisible()
  // 等 URL 被替换成 uuid，说明会话已创建
  await expect
    .poll(() => page.url().includes('uuid='), { timeout: 30_000 })
    .toBe(true)
}

interface TurnResult {
  turn: number
  prompt: string
  elapsedMs: number
  reply: string
  error: string
}

async function sendTurn(
  page: Page,
  turn: number,
  prompt: string,
): Promise<TurnResult> {
  const before = await messageLog(page).locator('> div').count()
  const startedAt = Date.now()

  await composer(page).fill(prompt)
  await sendButton(page).click()

  await expect
    .poll(() => messageLog(page).locator('> div').count(), {
      timeout: 180_000,
      message: `第 ${turn} 轮：等待新消息出现`,
    })
    .toBeGreaterThan(before)

  // 生成结束：发送键从「暂停生成」回到「发送消息」
  await expect(sendButton(page)).toHaveAttribute('aria-label', '发送消息', {
    timeout: 180_000,
  })

  const elapsedMs = Date.now() - startedAt
  const text = (await messageLog(page).innerText()).trim()
  const reply = text.slice(-400)

  await page.screenshot({ path: `${OUT}/turn-${turn}.png` })
  return { turn, prompt, elapsedMs, reply, error: '' }
}

test('大肥鱼：同一对话内连续三轮', async ({ page }) => {
  test.setTimeout(15 * 60_000)
  await page.setViewportSize({ width: 1280, height: 900 })

  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  page.on('requestfailed', (r) => {
    if (r.url().includes('/Api/')) {
      errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`)
    }
  })

  await page.addInitScript(
    ([token]) => {
      localStorage.setItem('haoka:client_token', token)
      localStorage.setItem(
        'auth:session',
        JSON.stringify({
          state: { user: { token, _source: 'api' } },
          version: 0,
        }),
      )
    },
    [TOKEN],
  )

  await openFreshConversation(page)

  const conversationUrl = page.url()
  const results: TurnResult[] = []

  results.push(await sendTurn(page, 1, '在吗？用一句话介绍一下你自己。'))
  results.push(await sendTurn(page, 2, '我刚才第一句问了你什么？'))
  results.push(await sendTurn(page, 3, '用一句话总结我们这三轮聊了什么。'))

  await page.screenshot({ path: `${OUT}/final.png`, fullPage: false })

  const report = {
    agent: AGENT_ID,
    conversationUrl,
    finishedAt: new Date().toISOString(),
    errors,
    turns: results,
  }

  const fs = await import('node:fs/promises')
  await fs.mkdir(OUT, { recursive: true })
  await fs.writeFile(`${OUT}/dialogue-live.json`, JSON.stringify(report, null, 2))

  console.log('=== LIVE REPORT ===')
  for (const r of results) {
    console.log(`#${r.turn} ${r.elapsedMs}ms :: ${r.prompt}`)
    console.log(`   reply: ${r.reply.replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  console.log('errors:', errors.length ? errors.join(' | ') : 'none')
  console.log('conversation:', conversationUrl)

  expect(errors).toEqual([])
})
