import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** 验证：工具日志是否被拆成「执行过程」折叠条，而不是留在气泡里 */

const BASE = 'http://127.0.0.1:5174'
const TOKEN = (await fs.readFile(path.join(os.tmpdir(), '0i0-token.txt'), 'utf8')).trim()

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
  [TOKEN],
)

const page = await context.newPage()
await page.goto(`${BASE}/#/dialogue?agent=672`)
const composer = page.locator('[data-slot="dialogue-composer-input"]')
await composer.waitFor({ state: 'visible', timeout: 40_000 })
await page.waitForTimeout(2500)

await composer.fill('查一下今天武汉的天气，一句话。')
await page.locator('[data-slot="dialogue-send-button"]').click()

const startedAt = Date.now()
while (Date.now() - startedAt < 240_000) {
  await page.waitForTimeout(2000)
  const busy = await page.evaluate(
    () =>
      document
        .querySelector('[data-slot="dialogue-send-button"]')
        ?.getAttribute('aria-label') !== '发送消息',
  )
  const rows = await page.locator('[role="log"] > div').count()
  if (!busy && rows > 1) break
}

const log = page.locator('[role="log"]')
const logText = await log.innerText().catch(() => '')
const bubbles = await log.locator('.markdown-body').allInnerTexts().catch(() => [])
const processBtns = await page.getByText(/^执行过程$/).count()
const leaked = bubbles.filter(
  (text) => text.includes('browser_read') || text.includes('历史工具数据'),
)

console.log('rows:', await log.locator('> div').count())
console.log('processBlocks:', processBtns)
console.log('bubblesWithToolData:', leaked.length)
console.log('leakedSample:', leaked[0]?.slice(0, 160).replace(/\n/g, ' '))
console.log('logTail:', logText.slice(-240).replace(/\n/g, ' '))

await fs.mkdir('test-results/probe', { recursive: true })
await page.screenshot({ path: 'test-results/probe/split-check.png' })
await browser.close()
