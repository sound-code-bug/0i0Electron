import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * 逐轮对话驱动脚本（人工/Agent 结合回复继续）。
 *
 * 用法：
 *   node test/e2e/live-chat.mjs --reset --agent 672 --message "开场白"
 *   node test/e2e/live-chat.mjs --message "第二轮要说的话"
 *
 * 会话 uuid 存在 test-results/live-session.json 里，后续调用自动续同一个对话。
 * 每次都会打开有头浏览器，发一条消息、等回复结束、打印回复、截图，然后关闭。
 */

const args = process.argv.slice(2)
const argOf = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback
}

const BASE = 'http://127.0.0.1:5174'
const AGENT = argOf('agent', '672')
const MESSAGE = argOf('message', '')
const RESET = args.includes('--reset')
const STATE = 'test-results/live-session.json'

const token = (await fs.readFile(path.join(os.tmpdir(), '0i0-token.txt'), 'utf8')).trim()

let state = { uuid: '' }
try {
  state = JSON.parse(await fs.readFile(STATE, 'utf8'))
} catch {
  /* 首次运行没有状态文件 */
}
if (RESET) state = { uuid: '' }

const browser = await chromium.launch({ headless: false })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
await context.addInitScript(
  ([t]) => {
    localStorage.setItem('haoka:client_token', t)
    localStorage.setItem(
      'auth:session',
      JSON.stringify({ state: { user: { token: t, _source: 'api' } }, version: 0 }),
    )
  },
  [token],
)

const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})

const url = state.uuid
  ? `${BASE}/#/dialogue?uuid=${state.uuid}`
  : `${BASE}/#/dialogue?agent=${AGENT}`

await page.goto(url)
const composer = page.locator('[data-slot="dialogue-composer-input"]')
await composer.waitFor({ state: 'visible', timeout: 30_000 })

if (!state.uuid) {
  await page.waitForFunction(() => location.hash.includes('uuid='), null, {
    timeout: 30_000,
  })
}
const matched = page.url().match(/uuid=([^&]+)/)
if (matched) state.uuid = decodeURIComponent(matched[1])

// 深链 ?uuid= 偶发卡在「加载中」且 activeId 为空（发送会提示请先选择会话）。
// 这里重载一次再等历史出现，规避该竞态。
await page.waitForTimeout(1200)
await page.reload()
await composer.waitFor({ state: 'visible', timeout: 30_000 })
await page
  .waitForFunction(
    () => document.querySelectorAll('[role="log"] > div').length >= 1,
    null,
    { timeout: 25_000 },
  )
  .catch(() => undefined)
await page.waitForTimeout(1200)

if (MESSAGE) {
  const before = await page.locator('[role="log"] > div').count()
  await composer.fill(MESSAGE)
  await page.locator('[data-slot="dialogue-send-button"]').click()

  await page.waitForFunction(
    (n) => document.querySelectorAll('[role="log"] > div').length > n,
    before,
    { timeout: 180_000 },
  )
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-slot="dialogue-send-button"]')
        ?.getAttribute('aria-label') === '发送消息',
    null,
    { timeout: 180_000 },
  )
  await page.waitForTimeout(500)
}

const blocks = page.locator('[role="log"] .animate-fade-up')
const total = await blocks.count()
const last = total ? await blocks.nth(total - 1).innerText() : ''
const rows = await page.locator('[role="log"] > div').count()

await fs.mkdir('test-results/live-session', { recursive: true })
await page.screenshot({ path: 'test-results/live-session/last.png' })
await browser.close()

await fs.mkdir('test-results', { recursive: true })
await fs.writeFile(STATE, JSON.stringify(state, null, 2))

console.log(`UUID=${state.uuid}`)
console.log(`ROWS=${rows}`)
console.log('--- LAST ---')
console.log(last.trim())
console.log('--- ERRORS ---')
console.log(errors.length ? errors.join('\n') : 'none')
