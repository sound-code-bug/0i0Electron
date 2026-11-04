import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** 打开 /digital-life 截图，用于评估现状 */
const TOKEN = (await fs.readFile(path.join(os.tmpdir(), '0i0-token.txt'), 'utf8')).trim()
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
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
await page.goto('http://127.0.0.1:5174/#/digital-life')
await page.waitForTimeout(6000)
await fs.mkdir('test-results/digital-life', { recursive: true })
await page.screenshot({ path: 'test-results/digital-life/current.png' })
const info = await page.evaluate(() => ({
  title: document.title,
  buttons: Array.from(document.querySelectorAll('button'))
    .map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim())
    .filter(Boolean)
    .slice(0, 40),
}))
console.log(JSON.stringify(info, null, 2))
await browser.close()
