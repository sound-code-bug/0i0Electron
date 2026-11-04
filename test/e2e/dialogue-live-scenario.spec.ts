import { expect, test, type Page } from '@playwright/test'

/**
 * 真实 agent 场景测试：任务型 + 角色扮演 + 用户选择。
 *
 * 前置：`pnpm exec vite --config vite.e2e.config.ts`（5174）+ DIALOGUE_TEST_TOKEN。
 * 会消耗真实额度，只在需要验收时手动跑。
 */

const TOKEN = process.env.DIALOGUE_TEST_TOKEN ?? ''
const AGENT_ID = process.env.DIALOGUE_TEST_AGENT ?? '672'
const BASE = 'http://127.0.0.1:5174'
const OUT = 'test-results/live-scenario'

test.skip(!TOKEN, '缺少 DIALOGUE_TEST_TOKEN')

const composer = (page: Page) =>
  page.locator('[data-slot="dialogue-composer-input"]')
const sendButton = (page: Page) =>
  page.locator('[data-slot="dialogue-send-button"]')
const messageLog = (page: Page) => page.locator('[role="log"]')
const rows = (page: Page) => messageLog(page).locator('> div')

/** 发一条，等新消息出现并等生成结束 */
async function sendAndWait(page: Page, text: string, label: string) {
  const before = await rows(page).count()
  const startedAt = Date.now()

  await composer(page).fill(text)
  await sendButton(page).click()

  await expect
    .poll(() => rows(page).count(), { timeout: 180_000, message: label })
    .toBeGreaterThan(before)
  await expect(sendButton(page)).toHaveAttribute('aria-label', '发送消息', {
    timeout: 180_000,
  })

  // 等流式收尾（光标消失）
  await page.waitForTimeout(600)
  return Date.now() - startedAt
}

test('大肥鱼：做事 → 角色对话 → 出选项 → 点选继续', async ({ page }) => {
  test.setTimeout(20 * 60_000)
  await page.setViewportSize({ width: 1280, height: 900 })

  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })

  await page.addInitScript(
    ([token]) => {
      localStorage.setItem('haoka:client_token', token)
      localStorage.setItem(
        'auth:session',
        JSON.stringify({ state: { user: { token, _source: 'api' } }, version: 0 }),
      )
    },
    [TOKEN],
  )

  await page.goto(`${BASE}/#/dialogue?agent=${AGENT_ID}`)
  await expect(composer(page)).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => page.url().includes('uuid='), { timeout: 30_000 }).toBe(true)

  const log: string[] = []
  const steps: Array<Record<string, unknown>> = []

  // 1) 任务型：让它真的去查东西，可能触发工具调用
  const t1 = await sendAndWait(
    page,
    '帮我查一下今天有什么科技新闻，只要三条，每条一句话。',
    '第 1 轮：任务',
  )
  const toolChipCount = await page.getByText(/工具执行记录/).count()
  await page.screenshot({ path: `${OUT}/1-task.png` })
  steps.push({ step: 1, kind: '任务', ms: t1, toolChip: toolChipCount > 0 })
  log.push(`#1 ${t1}ms toolChip=${toolChipCount > 0}`)

  // 2) 角色扮演：确认角色设定还在
  const t2 = await sendAndWait(
    page,
    '（凑近一点，小声）刚才那些东西里，你最在意哪一条？用你自己的话说。',
    '第 2 轮：角色',
  )
  await page.screenshot({ path: `${OUT}/2-roleplay.png` })
  steps.push({ step: 2, kind: '角色扮演', ms: t2 })
  log.push(`#2 ${t2}ms`)

  // 3) 要求给出可选项：应触发 FallbackChoiceCard
  const t3 = await sendAndWait(
    page,
    '现在帮我做点事。给我三个方案，用 A. B. C. 开头，每个一句话，我需要从中选一个。',
    '第 3 轮：出选项',
  )
  const choiceCard = page.locator('[data-fallback-choice]')
  const hasChoice = await choiceCard.isVisible().catch(() => false)
  await page.screenshot({ path: `${OUT}/3-choices.png` })
  steps.push({ step: 3, kind: '用户选择', ms: t3, choiceCard: hasChoice })
  log.push(`#3 ${t3}ms choiceCard=${hasChoice}`)
  expect(hasChoice, '第 3 轮应当出现用户选择列表').toBe(true)

  const optionCount = await choiceCard.locator('button').count()
  log.push(`   options(含继续)=${optionCount}`)

  // 4) 点第一个选项，验证选择能续上对话
  const beforeClick = await rows(page).count()
  await choiceCard.locator('button').first().click()
  await expect
    .poll(() => rows(page).count(), { timeout: 180_000, message: '点击选项后应继续对话' })
    .toBeGreaterThan(beforeClick)
  await expect(sendButton(page)).toHaveAttribute('aria-label', '发送消息', {
    timeout: 180_000,
  })
  await page.screenshot({ path: `${OUT}/4-after-choice.png` })
  steps.push({ step: 4, kind: '点选后继续', rows: await rows(page).count() })
  log.push(`#4 rows=${await rows(page).count()}`)

  const fs = await import('node:fs/promises')
  await fs.mkdir(OUT, { recursive: true })
  await fs.writeFile(
    `${OUT}/report.json`,
    JSON.stringify({ conversationUrl: page.url(), errors, steps, log }, null, 2),
  )

  console.log('=== SCENARIO ===')
  console.log(log.join('\n'))
  console.log('conversation:', page.url())
  console.log('errors:', errors.length ? errors.join(' | ') : 'none')

  expect(errors).toEqual([])
})
