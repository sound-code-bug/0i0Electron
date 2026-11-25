import { chromium } from 'playwright-core'

const EDGE = 'C://Program Files (x86)//Microsoft//Edge//Application//msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })

await ctx.addInitScript(() => {
  const u = { id: 1, uid: 10001, account: 'ada', user_nickname: 'Ada', avatar: '' }
  localStorage.setItem('auth:session', JSON.stringify({ state: { user: u, userInfo: u }, version: 0 }))
  localStorage.setItem('haoka:client_token', 'probe')
  localStorage.setItem('haoka:client_token_expire', String(Date.now() + 86400000))
})

const json = (route, body) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

await ctx.route('**/Api/**', async (route) => {
  const url = route.request().url()
  const method = route.request().method()
  if (url.includes('/skills/mine')) {
    return json(route, {
      status: 200,
      data: {
        data: [
          { skill_id: 1, name: '换装助手', is_enabled: true },
          { skill_id: 2, name: '姿势参考', is_enabled: true },
        ],
      },
    })
  }
  if (url.includes('/extensions/tools/installed')) {
    return json(route, { status: 200, data: { data: [{ tool_id: 81, is_enabled: false, name: '素材库' }] } })
  }
  if (url.includes('/extensions/tools/install') || url.includes('/extensions/tools/uninstall')) {
    return json(route, { status: 200, data: { tool_id: 81, is_enabled: method === 'POST' } })
  }
  if (url.includes('/client/conversations') && !url.includes('/messages')) {
    return json(route, { status: 200, data: { data: [{ uuid: 'conv-1', conv_type: 1, agent_id: 12, title: 't', agent_name: '大肥鱼', agent_icon: '', last_message_at: '2026-11-25 11:00:00' }], iTotalDisplayRecords: 1 } })
  }
  if (url.includes('/messages')) {
    return json(route, { status: 200, data: { conversation_id: 'conv-1', agent_id: 12, agent: { name: '大肥鱼', icon: '' }, title: 't', text_model: '', messages: [{ id: 1, role: 'user', content: '嗨', msg_type: 'text', created_at: '2026-11-25 11:00:00' }], has_more: false } })
  }
  if (url.includes('/client/agents') || url.includes('/client/characters')) {
    return json(route, { status: 200, data: [{ id: 12, name: '肥鱼', agent_name: '大肥鱼', avatar: '', color: '#7c3aed', tagline: '', status: '', emotion: '' }] })
  }
  return json(route, { status: 200, data: {} })
})

const page = await ctx.newPage()
await page.goto('http://127.0.0.1:5174/#/dialogue?uuid=conv-1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)

await page.getByRole('button', { name: /扩展/ }).first().click()
await page.waitForTimeout(900)

const before = await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('[aria-label="选择扩展"] button[aria-pressed]'))
  return buttons.map((b) => ({ text: b.textContent?.trim(), pressed: b.getAttribute('aria-pressed') }))
})

// 点两个技能行（多选）
const skillButtons = page.locator('[aria-label="选择扩展"] button[aria-pressed]').filter({ hasText: '换装助手' })
await skillButtons.first().click()
await page.locator('[aria-label="选择扩展"] button[aria-pressed]').filter({ hasText: '姿势参考' }).first().click()
await page.waitForTimeout(300)

const after = await page.evaluate(() => {
  const btn = document.querySelector('[aria-label="选择扩展"]')
  const skillRows = Array.from(document.querySelectorAll('[aria-label="选择扩展"] button[aria-pressed]')).filter(
    (b) => /换装助手|姿势参考/.test(b.textContent || ''),
  )
  return {
    selected: skillRows.map((b) => b.getAttribute('aria-pressed')),
    footer: btn?.textContent?.includes('已选 2 个技能') ?? false,
  }
})

console.log(JSON.stringify({ before, after }, null, 2))
await browser.close()
