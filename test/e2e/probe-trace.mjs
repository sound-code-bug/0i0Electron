import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * 探针：发一条会触发工具的消息，每 500ms 采样一次
 * [data-live-tool-trace] 是否出现，用来判断 thinkingTools 到底有没有值。
 */

const BASE = 'http://127.0.0.1:5174'
const UUID = process.env.PROBE_UUID || ''
const AGENT = process.env.PROBE_AGENT || '672'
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
const composer = page.locator('[data-slot="dialogue-composer-input"]')
await page.goto(UUID ? `${BASE}/#/dialogue?uuid=${UUID}` : `${BASE}/#/dialogue?agent=${AGENT}`)
await composer.waitFor({ state: 'visible', timeout: 40_000 })
await page.waitForTimeout(2500)

await composer.fill('查一下今天成都的天气，一句话。')
await page.locator('[data-slot="dialogue-send-button"]').click()

let seen = false
for (let i = 0; i < 120; i++) {
  await page.waitForTimeout(500)
  const el = page.locator('[data-live-tool-trace]')
  const visible = await el.isVisible().catch(() => false)
  if (visible) {
    seen = true
    const text = (await el.innerText().catch(() => '')).replace(/\n/g, ' ')
    console.log(`TRACE at ${(i + 1) * 0.5}s: ${text}`)
    await page.screenshot({ path: 'test-results/probe/trace-visible.png' })
    break
  }
}

const chips = await page.getByText(/工具执行记录/).count()
const body = await page.locator('[role="log"]').innerText().catch(() => '')
console.log(`traceSeen=${seen} toolChips=${chips}`)
console.log('log tail:', body.slice(-200).replace(/\n/g, ' '))

await page.screenshot({ path: 'test-results/probe/trace-final.png' })
await browser.close()
