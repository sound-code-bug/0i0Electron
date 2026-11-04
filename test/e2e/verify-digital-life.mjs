import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** 验证：摸头 → 动作类名 + 心情值变化 */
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
await page.waitForTimeout(5000)

const readMood = () =>
  page.locator('.dl-mood-value').innerText().catch(() => 'n/a')

const before = await readMood()
await page.locator('.dl-head-zone').dispatchEvent('pointerdown')
await page.waitForTimeout(220)

const motionClass = await page
  .locator('.dl-character-motion')
  .getAttribute('class')
  .catch(() => '')
const after = await readMood()

await fs.mkdir('test-results/digital-life', { recursive: true })
await page.screenshot({ path: 'test-results/digital-life/after-pet.png' })

console.log(JSON.stringify({ before, after, motionClass }, null, 2))

// 双击角色 = 拥抱
await page.waitForTimeout(1200)
await page.locator('.dl-character-stage').dblclick({ position: { x: 300, y: 300 } })
await page.waitForTimeout(300)
const afterHug = await readMood()
const hugClass = await page
  .locator('.dl-character-motion')
  .getAttribute('class')
  .catch(() => '')
console.log(JSON.stringify({ afterHug, hugClass }, null, 2))
await page.screenshot({ path: 'test-results/digital-life/after-hug.png' })

await browser.close()
