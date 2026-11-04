import { _electron as electron } from '@playwright/test'
import http from 'node:http'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * 常驻 Electron 测试会话。
 *
 * 启动一次、窗口一直开着，通过本地 HTTP 接口逐轮发消息：
 *   GET  /health                 查看当前状态
 *   POST /send   {message}       发一条并等回复结束，返回回复文本
 *   GET  /shot?name=xxx          截图到 test-results/live-electron/xxx.png
 *   POST /quit                   关闭窗口退出
 *
 * 启动：
 *   node test/e2e/electron-session.mjs
 */

const DEV_URL = 'http://127.0.0.1:5174'
const PORT = Number(process.env.LIVE_PORT || 8899)
const AGENT = process.env.LIVE_AGENT || '672'
/** 传入已有会话 uuid 可续聊，不传则新建 */
const LIVE_UUID = process.env.LIVE_UUID || ''
const OUT = 'test-results/live-electron'

const childEnv = {
  ...process.env,
  VITE_DEV_SERVER_URL: DEV_URL,
  NODE_ENV: 'development',
}
// 宿主环境带的这个变量会让 electron.exe 退化成 node，主进程 ESM 直接崩
delete childEnv.ELECTRON_RUN_AS_NODE

const app = await electron.launch({
  executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
  args: [path.resolve('dist-electron/main/index.js')],
  env: childEnv,
})

const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')

const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('response', (r) => {
  if (r.url().includes('/Api/') && r.status() >= 400) {
    errors.push(`http ${r.status()} ${new URL(r.url()).pathname}`)
  }
})

const composer = page.locator('[data-slot="dialogue-composer-input"]')
const sendButton = page.locator('[data-slot="dialogue-send-button"]')

// ---- 登录态（dev server 来源与正式包的 file:// 不共享存储）----
// firstWindow 初始可能停在 about:blank，没有 origin 时访问 localStorage 会抛
// SecurityError，所以先显式导航到 dev server 再注入。
await page.goto(DEV_URL, { waitUntil: 'domcontentloaded' }).catch(() => undefined)

const token = (await fs.readFile(path.join(os.tmpdir(), '0i0-token.txt'), 'utf8')).trim()
const hasToken = await page.evaluate(() => localStorage.getItem('haoka:client_token'))
if (!hasToken) {
  await page.evaluate(([t]) => {
    localStorage.setItem('haoka:client_token', t)
    localStorage.setItem(
      'auth:session',
      JSON.stringify({ state: { user: { token: t, _source: 'api' } }, version: 0 }),
    )
  }, [token])
}

// ---- 进入对话页 ----
async function openDialogue(agentId = AGENT) {
  const target = LIVE_UUID
    ? `${DEV_URL}/#/dialogue?uuid=${LIVE_UUID}`
    : `${DEV_URL}/#/dialogue?agent=${agentId}`
  await page.goto(target)
  await composer.waitFor({ state: 'visible', timeout: 45_000 })
  // 等会话创建完成
  await page
    .waitForFunction(() => location.hash.includes('uuid=') || location.hash.includes('agent='), null, {
      timeout: 30_000,
    })
    .catch(() => undefined)
  await page.waitForTimeout(1500)
}
await openDialogue()

async function snapshot() {
  return {
    url: page.url(),
    rows: await page.locator('[role="log"] > div').count(),
    composer: await composer.isVisible().catch(() => false),
    choice: await page.locator('[data-fallback-choice]').isVisible().catch(() => false),
    toolChips: await page.getByText(/工具执行记录/).count(),
    trace: await page
      .locator('[data-live-tool-trace]')
      .isVisible()
      .catch(() => false),
    traceText: await page
      .locator('[data-live-tool-trace]')
      .innerText()
      .catch(() => ''),
    busy:
      (await page
        .locator('[data-slot="dialogue-send-button"]')
        .getAttribute('aria-label')
        .catch(() => '发送消息')) !== '发送消息',
    errors: errors.slice(-20),
  }
}

/** 发一条并等待生成真正结束（稳定 3 秒且发送键回到「发送消息」） */
async function send(message) {
  const before = await page.locator('[role="log"] > div').count()
  const startedAt = Date.now()

  await composer.fill(message)
  await sendButton.click()

  await page.waitForFunction(
    (n) => document.querySelectorAll('[role="log"] > div').length > n,
    before,
    { timeout: 240_000 },
  )

  let lastText = ''
  let stable = 0
  let traceSeen = false
  let traceText = ''
  let traceShot = ''
  while (Date.now() - startedAt < 240_000) {
    await page.waitForTimeout(1000)
    const text = await page.locator('[role="log"]').innerText()
    const busy = await page.evaluate(
      () =>
        document
          .querySelector('[data-slot="dialogue-send-button"]')
          ?.getAttribute('aria-label') !== '发送消息',
    )

    // 工具执行过程条：第一次出现时立刻截图，作为「过程可见」的证据
    if (!traceSeen) {
      const visible = await page
        .locator('[data-live-tool-trace]')
        .isVisible()
        .catch(() => false)
      if (visible) {
        traceSeen = true
        traceText = await page
          .locator('[data-live-tool-trace]')
          .innerText()
          .catch(() => '')
        await fs.mkdir(OUT, { recursive: true })
        traceShot = `${OUT}/trace-${Date.now()}.png`
        await page.screenshot({ path: traceShot }).catch(() => undefined)
      }
    }

    if (text === lastText && !busy) {
      stable += 1
      if (stable >= 3) break
    } else {
      stable = 0
      lastText = text
    }
  }

  const blocks = page.locator('[role="log"] .animate-fade-up')
  const total = await blocks.count()
  const reply = total ? (await blocks.nth(total - 1).innerText()).trim() : ''

  await fs.mkdir(OUT, { recursive: true })
  await page.screenshot({ path: `${OUT}/latest.png` })

  return {
    elapsedMs: Date.now() - startedAt,
    reply,
    traceSeen,
    traceText,
    traceShot,
    ...(await snapshot()),
  }
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)
  const reply = (code, payload) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(payload))
  }

  try {
    if (url.pathname === '/health') return reply(200, { ok: true, ...(await snapshot()) })

    if (url.pathname === '/shot') {
      const name = url.searchParams.get('name') || 'shot'
      await fs.mkdir(OUT, { recursive: true })
      await page.screenshot({ path: `${OUT}/${name}.png` })
      return reply(200, { ok: true, file: `${OUT}/${name}.png` })
    }

    if (url.pathname === '/reload') {
      // 改了渲染层代码后热更新不可用（watcher 已关），用这个重载并等待就绪
      await page.reload()
      await composer.waitFor({ state: 'visible', timeout: 45_000 })
      await page.waitForTimeout(1500)
      return reply(200, { ok: true, ...(await snapshot()) })
    }

    if (url.pathname === '/send' && req.method === 'POST') {
      const body = await readBody(req)
      if (!body.message) return reply(400, { ok: false, error: 'message required' })
      const result = await send(String(body.message))
      return reply(200, { ok: true, ...result })
    }

    if (url.pathname === '/quit') {
      await app.close()
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"ok":true}')
      setTimeout(() => process.exit(0), 300)
      return
    }

    return reply(404, { ok: false, error: 'not found' })
  } catch (error) {
    return reply(500, { ok: false, error: error instanceof Error ? error.message : String(error) })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`READY http://127.0.0.1:${PORT}  url=${page.url()}`)
})
