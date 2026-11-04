import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** 采样 window.__dlgDebug：确认工具状态到底什么时候有值 */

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

await composer.fill('查一下今天南京的天气，一句话。')
await page.locator('[data-slot="dialogue-send-button"]').click()

const startedAt = Date.now()
let lastSig = ''
let idle = 0
let shot = false

while (Date.now() - startedAt < 200_000) {
  await page.waitForTimeout(700)
  const dbg = await page.evaluate(() => window.__dlgDebug ?? null).catch(() => null)
  if (!dbg) continue

  const sig = JSON.stringify({
    sending: dbg.sending,
    tools: dbg.tools.map((t) => `${t.name}:${t.status}`),
  })

  if (sig !== lastSig) {
    const t = ((Date.now() - startedAt) / 1000).toFixed(1)
    const labels = dbg.tools.map((tool) => tool.label || tool.name).join(' / ')
    console.log(`[${t}s] sending=${dbg.sending} thinking=${dbg.thinking} tools=${dbg.tools.length} ${labels}`)
    lastSig = sig

    if (dbg.tools.length > 0 && !shot) {
      shot = true
      await fs.mkdir('test-results/probe', { recursive: true })
      await page.screenshot({ path: 'test-results/probe/tools-live.png' })
      const traceVisible = await page
        .locator('[data-live-tool-trace]')
        .isVisible()
        .catch(() => false)
      console.log(`    traceVisible=${traceVisible}`)
    }
  }

  if (!dbg.sending) {
    idle += 1
    if (idle >= 3 && (await page.locator('[role="log"] > div').count()) > 1) break
  } else {
    idle = 0
  }
}

const rows = await page.locator('[role="log"] > div').count()
console.log('done rows=', rows, 'elapsed=', ((Date.now() - startedAt) / 1000).toFixed(1))
await page.screenshot({ path: 'test-results/probe/final.png' })
await browser.close()
