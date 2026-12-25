/**
 * 无头联网工具：web_fetch / web_search。
 *
 * 走主进程的 fetch，不打开任何窗口。
 * 「读一个网页」不该在用户屏幕上弹浏览器——那是 open_webpage 的语义。
 */

import { BrowserWindow } from 'electron'

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

export interface WebToolResult {
  ok: boolean
  data?: unknown
  error?: string
}

const MAX_BYTES = 200 * 1024
const HARD_MAX_BYTES = 2 * 1024 * 1024
/** SSRF 防护：拦 localhost/私网/保留地址（域名解析绕过需 DNS 校验，此处拦字面量与常见主机名） */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 127 || a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224
}
function assertPublicUrl(url: string): void {
  const u = new URL(url)
  if (!/^https?:$/.test(u.protocol)) throw new Error('只允许 http/https')
  if (isBlockedHost(u.hostname)) throw new Error('禁止访问本地/私网地址')
}

const TIMEOUT_MS = 20_000

async function request(url: string): Promise<{ status: number; body: string; finalUrl: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    assertPublicUrl(url)
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    })
    assertPublicUrl(response.url || url)
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (declared > HARD_MAX_BYTES) throw new Error('响应过大')
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > HARD_MAX_BYTES) throw new Error('响应过大')
    const body = buffer.subarray(0, MAX_BYTES).toString('utf8')
    return { status: response.status, body, finalUrl: response.url || url }
  } finally {
    clearTimeout(timer)
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z#0-9]+);/gi, (match, name) => ENTITIES[String(name).toLowerCase()] ?? match)
}

/** 粗暴但够用的正文提取：去脚本/样式/标签，压缩空白 */
function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/(p|div|section|article|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return match ? decodeEntities(match[1]).replace(/\s+/g, ' ').trim() : ''
}

function resolveImageUrl(candidate: string, baseUrl: string): string {
  const value = decodeEntities(candidate).trim()
  if (!value) return ''
  try {
    const resolved = new URL(value, baseUrl)
    return /^https?:$/.test(resolved.protocol) ? resolved.href : ''
  } catch {
    return ''
  }
}

function extractPreviewImage(html: string, baseUrl: string): string {
  const candidates: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (
      !/\b(?:property|name)\s*=\s*["'](?:og:image(?::url)?|twitter:image(?::src)?)["']/i.test(
        tag,
      )
    ) {
      continue
    }
    const content = tag.match(/\bcontent\s*=\s*(["'])(.*?)\1/is)?.[2]
    if (content) candidates.push(content)
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/\brel\s*=\s*["']image_src["']/i.test(tag)) continue
    const href = tag.match(/\bhref\s*=\s*(["'])(.*?)\1/is)?.[2]
    if (href) candidates.push(href)
  }
  for (const candidate of candidates) {
    const resolved = resolveImageUrl(candidate, baseUrl)
    if (resolved) return resolved
  }
  return ''
}

/**
 * 隐藏窗口抓取：真浏览器内核，但 show:false，用户看不到。
 *
 * 纯 HTTP 抓回来往往是空壳（内容靠 JS 渲染），这时候必须让页面真正跑起来。
 * 这也是"无头浏览器"该有的样子：能力在本地，窗口不在用户屏幕上。
 */
async function fetchWithHiddenWindow(url: string): Promise<WebToolResult> {
  let win: BrowserWindow | null = null
  try {
    win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 900,
      skipTaskbar: true,
      focusable: false,
      webPreferences: {
        javascript: true,
        images: false,
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    })

    assertPublicUrl(url)
    await win.loadURL(url)
    // 给 SPA 一点渲染时间；不做无限等待，读不到就如实返回
    await new Promise((resolve) => setTimeout(resolve, 1200))

    const payload = (await win.webContents.executeJavaScript(
      `(() => ({
        title: document.title || '',
        text: document.body ? document.body.innerText : '',
        imageUrl: (() => {
          const meta = document.querySelector(
            'meta[property="og:image"],meta[property="og:image:url"],meta[name="twitter:image"],meta[name="twitter:image:src"]'
          );
          const link = document.querySelector('link[rel="image_src"]');
          const value = meta?.getAttribute('content') || link?.getAttribute('href') || '';
          try {
            if (!value) return '';
            const resolved = new URL(value, location.href);
            return /^https?:$/.test(resolved.protocol) ? resolved.href : '';
          } catch { return ''; }
        })(),
      }))()`,
      true,
    )) as { title?: string; text?: string; imageUrl?: string }

    const text = String(payload?.text ?? '').replace(/[ \t\u00a0]+/g, ' ').trim()
    if (text === '') {
      // 空壳页面（需要登录、纯前端渲染）读不到正文，但窗口确实加载过：
      // 返回 empty 而不是 ok，模型才不会把它当成「页面已打开」。
      return {
        ok: true,
        data: {
          url,
          title: String(payload?.title ?? ''),
          length: 0,
          text: '',
          truncated: false,
          empty: true,
          mode: 'headless-window',
        },
      }
    }

    return {
      ok: true,
      data: {
        url,
        title: String(payload?.title ?? ''),
        length: text.length,
        text: text.slice(0, 20_000),
        truncated: text.length > 20_000,
        ...(payload?.imageUrl ? { image_url: String(payload.imageUrl) } : {}),
        mode: 'headless-window',
      },
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  } finally {
    try {
      win?.destroy()
    } catch {
      /* ignore */
    }
  }
}

/** 读取一个网页的正文（不打开窗口） */
export async function webFetch(url: string): Promise<WebToolResult> {
  let target = String(url ?? '').trim()
  if (!target) return { ok: false, error: '缺少 url' }
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`

  let httpFailure = ''
  try {
    const { status, body, finalUrl } = await request(target)
    if (status >= 400) {
      httpFailure = `网页返回 ${status}`
    } else {
      const isHtml = /<html|<body|<div/i.test(body)
      const text = isHtml ? htmlToText(body) : body.trim()
      // 正文太少（或几乎没有汉字）说明是 JS 渲染的空壳，交给隐藏窗口
      const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length
      const looksEmpty = text.length < 400 && cjk < 20
      if (!looksEmpty) {
        const previewImage = extractPreviewImage(body, finalUrl)
        return {
          ok: true,
          data: {
            url: finalUrl,
            title: isHtml ? extractTitle(body) : '',
            length: text.length,
            text: text.slice(0, 20_000),
            truncated: text.length > 20_000,
            ...(previewImage ? { image_url: previewImage } : {}),
            mode: 'http',
          },
        }
      }
      httpFailure = '静态抓取拿不到正文'
    }
  } catch (error) {
    httpFailure =
      error instanceof Error
        ? error.name === 'AbortError'
          ? '请求超时'
          : error.message
        : String(error)
  }

  const headless = await fetchWithHiddenWindow(target)
  if (headless.ok) return headless

  return {
    ok: false,
    error: `${httpFailure}；隐藏窗口也没读到：${headless.error ?? '未知错误'}`,
  }
}

interface SearchHit {
  title: string
  url: string
  snippet: string
}

function parseBing(html: string): SearchHit[] {
  const hits: SearchHit[] = []
  const blocks = html.split(/<li class="b_algo"/i).slice(1)
  for (const block of blocks) {
    const link = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!link) continue
    const snippet =
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] ??
      block.match(/<div class="b_caption"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
      ''
    const url = decodeEntities(link[1])
    if (!/^https?:\/\//i.test(url)) continue
    hits.push({
      title: decodeEntities(link[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
      url,
      snippet: htmlToText(snippet).slice(0, 220),
    })
    if (hits.length >= 8) break
  }
  return hits
}

function parseDuckDuckGo(html: string): SearchHit[] {
  const hits: SearchHit[] = []
  const blocks = html.split(/<div class="result results_links/i).slice(1)
  for (const block of blocks) {
    const link = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!link) continue
    let url = decodeEntities(link[1])
    // DDG 会包一层 /l/?uddg=
    const wrapped = url.match(/uddg=([^&]+)/)
    if (wrapped) url = decodeURIComponent(wrapped[1])
    const snippet = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? ''
    if (!/^https?:\/\//i.test(url)) continue
    hits.push({
      title: decodeEntities(link[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
      url,
      snippet: htmlToText(snippet).slice(0, 220),
    })
    if (hits.length >= 8) break
  }
  return hits
}

/** 搜索网页（不打开窗口），返回标题 + 链接 + 摘要 */
export async function webSearch(query: string): Promise<WebToolResult> {
  const keyword = String(query ?? '').trim()
  if (!keyword) return { ok: false, error: '缺少 query' }

  const endpoints = [
    `https://cn.bing.com/search?q=${encodeURIComponent(keyword)}&setlang=zh-CN`,
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(keyword)}`,
  ]

  const errors: string[] = []
  for (const endpoint of endpoints) {
    try {
      const { status, body } = await request(endpoint)
      if (status >= 400) {
        errors.push(`${new URL(endpoint).host} ${status}`)
        continue
      }
      const hits = endpoint.includes('bing') ? parseBing(body) : parseDuckDuckGo(body)
      if (hits.length) {
        return { ok: true, data: { query: keyword, engine: new URL(endpoint).host, results: hits } }
      }
      errors.push(`${new URL(endpoint).host} 没有解析到结果`)
    } catch (error) {
      errors.push(`${new URL(endpoint).host}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return { ok: false, error: `搜索失败：${errors.join('；')}` }
}

/** 按工具名分发（web_search / web_fetch） */
export async function runWebTool(name: string, args: unknown): Promise<WebToolResult> {
  const payload = (args ?? {}) as Record<string, unknown>
  if (name === 'web_fetch') return webFetch(String(payload.url ?? ''))
  if (name === 'web_search') return webSearch(String(payload.query ?? ''))
  return { ok: false, error: `未知联网工具：${name}` }
}
