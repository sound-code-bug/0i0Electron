import { _electron as electron } from '@playwright/test'
import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 真实 Electron 窗口里的逐轮对话驱动（浏览器类工具只有在这里才能用）。
 *
 * 用法：
 *   node test/e2e/electron-chat.mjs --probe
 *   node test/e2e/electron-chat.mjs --reset --agent 672 --message "开场白"
 *   node test/e2e/electron-chat.mjs --message "续上一轮"
 */

const args = process.argv.slice(2)
const argOf = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback
}

const DEV_URL = 'http://127.0.0.1:5174'
const AGENT = argOf('agent', '672')
const MESSAGE = argOf('message', '')
const RESET = args.includes('--reset')
const PROBE = args.includes('--probe')
const STATE = 'test-results/live-session.json'

let state = { uuid: '' }
try {
  state = JSON.parse(await fs.readFile(STATE, 'utf8'))
} catch {
  /* 首次运行 */
}
if (RESET) state = { uuid: '' }

// 关键：宿主环境里带着 ELECTRON_RUN_AS_NODE，会让 electron.exe 退化成 node，
// 主进程 ESM 里 import { app } from 'electron' 直接报错退出。启动前必须摘掉。
const childEnv = { ...process.env, VITE_DEV_SERVER_URL: DEV_URL, NODE_ENV: 'development' }
delete childEnv.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
  args: [path.resolve('dist-electron/main/index.js')],
  env: childEnv,
})

const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')

// localStorage 按来源隔离：正式包是 file://，这里加载的是 dev server，
// 所以要把已抓到的有效 token 注进当前来源，否则会停在登录页。
try {
  const token = (await fs.readFile(path.join(os.tmpdir(), '0i0-token.txt'), 'utf8')).trim()
  const existing = await page.evaluate(() => localStorage.getItem('haoka:client_token'))
  if (!existing && token) {
    await page.evaluate(
      ([t]) => {
        localStorage.setItem('haoka:client_token', t)
        localStorage.setItem(
          'auth:session',
          JSON.stringify({ state: { user: { token: t, _source: 'api' } }, version: 0 }),
        )
      },
      [token],
    )
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
  }
} catch {
  /* 没有 token 文件时照常继续，后面会停在登录页 */
}

const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})

const composer = page.locator('[data-slot="dialogue-composer-input"]')

if (PROBE) {
  await page.waitForTimeout(4000)
  const token = await page.evaluate(() => localStorage.getItem('haoka:client_token'))
  console.log('URL=' + page.url())
  console.log('TITLE=' + (await page.title()))
  console.log('TOKEN=' + (token ? `present(len=${token.length})` : 'missing'))
  console.log('COMPOSER_VISIBLE=' + (await composer.isVisible().catch(() => false)))
  await fs.mkdir('test-results/electron', { recursive: true })
  await page.screenshot({ path: 'test-results/electron/probe.png' })
  console.log('errors:', errors.length ? errors.join(' | ') : 'none')
  await app.close()
  process.exit(0)
}

// 进入目标会话
const hash = state.uuid
  ? `#/dialogue?uuid=${state.uuid}`
  : `#/dialogue?agent=${AGENT}`
await page.evaluate((h) => {
  location.hash = h
}, hash)

await composer.waitFor({ state: 'visible', timeout: 40_000 })

if (!state.uuid) {
  await page.waitForFunction(() => location.hash.includes('uuid='), null, {
    timeout: 40_000,
  })
}
const matched = page.url().match(/uuid=([^&]+)/)
if (matched) state.uuid = decodeURIComponent(matched[1])

if (MESSAGE) {
  const before = await page.locator('[role="log"] > div').count()
  await composer.fill(MESSAGE)
  await page.locator('[data-slot="dialogue-send-button"]').click()

  await page.waitForFunction(
    (n) => document.querySelectorAll('[role="log"] > div').length > n,
    before,
    { timeout: 240_000 },
  )
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-slot="dialogue-send-button"]')
        ?.getAttribute('aria-label') === '发送消息',
    null,
    { timeout: 240_000 },
  )
  await page.waitForTimeout(800)
}

const blocks = page.locator('[role="log"] .animate-fade-up')
const total = await blocks.count()
const last = total ? await blocks.nth(total - 1).innerText() : ''
const rows = await page.locator('[role="log"] > div').count()
const choiceVisible = await page
  .locator('[data-fallback-choice]')
  .isVisible()
  .catch(() => false)
const toolChips = await page.getByText(/工具执行记录/).count()

await fs.mkdir('test-results/live-session', { recursive: true })
await page.screenshot({ path: 'test-results/live-session/electron-last.png' })
await app.close()

await fs.mkdir('test-results', { recursive: true })
await fs.writeFile(STATE, JSON.stringify(state, null, 2))

console.log(`UUID=${state.uuid}`)
console.log(`ROWS=${rows} CHOICE=${choiceVisible} TOOLCHIP=${toolChips}`)
console.log('--- LAST ---')
console.log(last.trim())
console.log('--- ERRORS ---')
console.log(errors.length ? errors.join('\n') : 'none')
