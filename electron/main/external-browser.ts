import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { app } from 'electron'
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from 'playwright-core'

const DEBUG_HOST = '127.0.0.1'
const INTERACTIVE_SELECTOR =
  'a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]'
const MAX_SNAPSHOT_ITEMS = 120

/**
 * CDP 调试端口。
 *
 * 不再固定 9333：固定端口等于把「可被本地任意程序连接的调试入口」暴露出去
 *（本机其他进程连上就能完全控制浏览器）。这里每次启动挑一个随机空闲端口，
 * 只绑定 127.0.0.1，并且端口只保存在本进程内存里，不写盘、不暴露给渲染层。
 */
let debugPort: number | null = null

let browserPromise: Promise<Browser> | null = null
let activePage: Page | null = null

function endpointUrl(): string {
  return debugPort ? `http://${DEBUG_HOST}:${debugPort}` : ''
}

/** 向系统申请一个随机可用端口，随后立刻释放，交给 Chromium 绑定。 */
async function pickFreeLoopbackPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen({ host: DEBUG_HOST, port: 0, exclusive: true }, () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => {
        if (port > 0) resolve(port)
        else reject(new Error('无法分配本地调试端口'))
      })
    })
  })
}

function browserExecutable(): string {
  const candidates = [
    // 优先 Chrome，其次 Edge；两者都是 Chromium 内核，可走同一套 CDP。
    path.join(
      process.env.PROGRAMFILES || 'C:\\Program Files',
      'Google',
      'Chrome',
      'Application',
      'chrome.exe',
    ),
    path.join(
      process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
      'Google',
      'Chrome',
      'Application',
      'chrome.exe',
    ),
    path.join(
      process.env.LOCALAPPDATA || '',
      'Google',
      'Chrome',
      'Application',
      'chrome.exe',
    ),
    path.join(
      process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)',
      'Microsoft',
      'Edge',
      'Application',
      'msedge.exe',
    ),
    path.join(
      process.env.PROGRAMFILES || 'C:\\Program Files',
      'Microsoft',
      'Edge',
      'Application',
      'msedge.exe',
    ),
    path.join(
      process.env.LOCALAPPDATA || '',
      'Microsoft',
      'Edge',
      'Application',
      'msedge.exe',
    ),
  ]
  return candidates.find((candidate) => candidate && existsSync(candidate)) || ''
}

async function endpointReady(): Promise<boolean> {
  const url = endpointUrl()
  if (!url) return false
  try {
    const response = await fetch(`${url}/json/version`, {
      signal: AbortSignal.timeout(800),
    })
    return response.ok
  } catch {
    return false
  }
}

async function waitForEndpoint(): Promise<void> {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (await endpointReady()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  // 端口不可用就丢弃，下次启动重新选一个。
  debugPort = null
  throw new Error('AI 桌面浏览器启动超时，请确认已安装 Chrome 或 Microsoft Edge')
}

async function launchDedicatedEdge(): Promise<void> {
  if (await endpointReady()) return

  const executable = browserExecutable()
  if (!executable) throw new Error('未找到 Chrome 或 Microsoft Edge，请先安装其中一个')

  const profileDir = path.join(app.getPath('userData'), 'ai-browser-profile')
  await fs.mkdir(profileDir, { recursive: true })
  debugPort = await pickFreeLoopbackPort()
  const child = spawn(
    executable,
    [
      `--remote-debugging-port=${debugPort}`,
      `--remote-debugging-address=${DEBUG_HOST}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    },
  )
  child.unref()
  await waitForEndpoint()
}

async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    try {
      const connected = await browserPromise
      if (connected.isConnected()) return connected
    } catch {
      // 上一次启动失败（端口被抢等）：清掉缓存的 Promise，允许重试。
    }
    browserPromise = null
  }
  browserPromise = (async () => {
    await launchDedicatedEdge()
    const endpoint = endpointUrl()
    if (!endpoint) throw new Error('AI 桌面浏览器调试端口不可用')
    return chromium.connectOverCDP(endpoint)
  })()
  return browserPromise
}

function context(browser: Browser): BrowserContext {
  const existing = browser.contexts()[0]
  if (existing) return existing
  throw new Error('AI 桌面浏览器没有可用上下文')
}

async function getPage(): Promise<Page> {
  if (activePage && !activePage.isClosed()) return activePage
  const browser = await getBrowser()
  const browserContext = context(browser)
  activePage = browserContext.pages().find((page) => !page.isClosed()) || null
  if (!activePage) activePage = await browserContext.newPage()
  return activePage
}

function ok(data: unknown) {
  return { ok: true, data }
}

function fail(error: unknown) {
  return {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  }
}

export async function executeExternalBrowser(
  action: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  try {
    if (action === 'status') {
      return ok({
        endpoint: endpointUrl(),
        connected: await endpointReady(),
      })
    }

    // 只有 open 才有资格启动浏览器。
    // read / snapshot / eval 这些"读一下、看一眼"的动作不该把窗口弹到用户脸上——
    // 之前 getPage() 会在没连上时自动 launchDedicatedEdge()，一次普通的网页读取就弹出 Edge。
    if (action !== 'open' && !(await endpointReady())) {
      return fail(
        '桌面浏览器没有打开。读取网页请用服务端的 web_fetch（browser_read 传 url），它不需要浏览器。',
      )
    }

    const page = await getPage()
    switch (action) {
      case 'open': {
        const url = String(args.url ?? '').trim()
        if (!/^(https?|file):\/\//i.test(url)) {
          throw new Error('桌面浏览器仅支持 http://、https:// 或 file:// 地址')
        }
        await page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: 30_000,
        })
        return ok({
          mode: 'desktop',
          url: page.url(),
          title: await page.title(),
        })
      }
      case 'snapshot':
        return ok(
          await page.evaluate(
            ({ selector, limit }) => {
              const nodes = Array.from(
                document.querySelectorAll(selector),
              )
              const items: Array<Record<string, unknown>> = []
              for (let index = 0; index < nodes.length; index += 1) {
                if (items.length >= limit) break
                const element = nodes[index] as HTMLElement
                const style = window.getComputedStyle(element)
                if (
                  style.display === 'none' ||
                  style.visibility === 'hidden' ||
                  Number(style.opacity) === 0 ||
                  element.getClientRects().length === 0
                ) {
                  continue
                }
                const text = (
                  element.innerText ||
                  (element as HTMLInputElement).value ||
                  element.getAttribute('aria-label') ||
                  (element as HTMLInputElement).placeholder ||
                  ''
                )
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 80)
                const tag = element.tagName.toLowerCase()
                if (!text && tag === 'a') continue
                items.push({
                  index,
                  tag,
                  ...(text ? { text } : {}),
                  ...(element.getAttribute('href')
                    ? { href: element.getAttribute('href') }
                    : {}),
                  ...(element.getAttribute('placeholder')
                    ? {
                        placeholder:
                          element.getAttribute('placeholder'),
                      }
                    : {}),
                })
              }
              return {
                url: location.href,
                title: document.title,
                items,
              }
            },
            {
              selector: INTERACTIVE_SELECTOR,
              limit: MAX_SNAPSHOT_ITEMS,
            },
          ),
        )
      case 'read':
        return ok(
          await page.evaluate(() => ({
            url: location.href,
            title: document.title,
            description:
              document
                .querySelector('meta[name="description"]')
                ?.getAttribute('content') || '',
            text: (document.body?.innerText || '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 6000),
          })),
        )
      case 'click': {
        const selector = String(args.selector ?? '').trim()
        const text = String(args.text ?? '').trim()
        if (selector) {
          await page.locator(selector).first().click()
        } else if (text) {
          await page.getByText(text, { exact: false }).first().click()
        } else {
          const index = Number(args.index)
          if (!Number.isInteger(index) || index < 0) {
            throw new Error('点击需要 index、selector 或 text')
          }
          const clicked = await page.evaluate(
            ({ selector, index }) => {
              const element = Array.from(
                document.querySelectorAll(selector),
              )[index] as HTMLElement | undefined
              if (!element) return false
              element.scrollIntoView({ block: 'center' })
              element.click()
              return true
            },
            { selector: INTERACTIVE_SELECTOR, index },
          )
          if (!clicked) throw new Error('页面元素不存在或已经失效')
        }
        return ok({ clicked: true })
      }
      case 'type': {
        const content = String(args.text ?? '')
        if (!content) throw new Error('输入内容不能为空')
        const selector = String(args.selector ?? '').trim()
        const index = Number(args.index)
        let locator: Locator
        if (selector) {
          locator = page.locator(selector).first()
        } else if (Number.isInteger(index) && index >= 0) {
          locator = page
            .locator(INTERACTIVE_SELECTOR)
            .nth(index)
        } else {
          locator = page
            .locator(
              'input:not([type="hidden"]),textarea,[contenteditable="true"],[role="searchbox"]',
            )
            .first()
        }
        await locator.fill(content)
        if (args.submit === true) await locator.press('Enter')
        return ok({ typed: true, submitted: args.submit === true })
      }
      case 'eval': {
        const script = String(args.script ?? '')
        if (!script) throw new Error('script 不能为空')
        // 只允许在真实网页（http/https）里执行脚本。
        // file://、about:blank、devtools://、data: 等页面可能承载本地文件或内部上下文。
        const currentUrl = page.url()
        let protocol = ''
        try {
          protocol = new URL(currentUrl).protocol.toLowerCase()
        } catch {
          protocol = ''
        }
        if (protocol !== 'http:' && protocol !== 'https:') {
          throw new Error(
            `eval 只允许在 http/https 页面执行，当前页面：${currentUrl || 'about:blank'}`,
          )
        }
        const value = await page.evaluate((source) => {
          return (0, eval)(source)
        }, script)
        return ok(value ?? null)
      }
      case 'back':
        await page.goBack({ waitUntil: 'domcontentloaded' })
        return ok({ action: 'back' })
      case 'forward':
        await page.goForward({ waitUntil: 'domcontentloaded' })
        return ok({ action: 'forward' })
      case 'reload':
        await page.reload({ waitUntil: 'domcontentloaded' })
        return ok({ action: 'reload' })
      default:
        throw new Error(`不支持的桌面浏览器操作：${action}`)
    }
  } catch (error) {
    return fail(error)
  }
}
