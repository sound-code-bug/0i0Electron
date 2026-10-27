import { expect, test, type Page, type Route } from '@playwright/test'

test.use({ channel: 'chrome' })

const OUTPUT_DIR = 'test-results/digital-life-audit'

function json(route: Route, data: unknown) {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ status: 200, info: 'ok', data }),
  })
}

async function preparePage(page: Page) {
  await page.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem(
      'auth:session',
      JSON.stringify({
        state: { user: { token: 'test-token', _source: 'api' } },
        version: 0,
      }),
    )
    localStorage.setItem('haoka:client_token', 'test-token')
  })

  await page.route('**/Api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^\/Api/, '')

    if (path === '/client/agents/home-assistant') {
      return json(route, { id: 108, name: '0i0助手', category: 1 })
    }

    if (path === '/client/conversations/start') {
      return json(route, {
        id: 901,
        uuid: 'digital-life-audit-uuid',
        agent_id: 108,
        agent_name: '0i0助手',
        chat_mode: 'roleplay',
        title: '0i0助手',
      })
    }

    if (path === '/client/chat') {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: [
          'event: start',
          'data: {"conversation_id":"digital-life-audit-uuid"}',
          '',
          'event: chunk',
          'data: {"content":"我记住了，会陪你一起看书的。","message_index":0}',
          '',
          'event: done',
          'data: {}',
          '',
        ].join('\n'),
      })
    }

    if (path === '/client/users/info') {
      return json(route, {
        id: 1,
        nickname: '测试用户',
        avatar: '',
      })
    }

    return json(route, null)
  })
}

async function openDigitalLife(page: Page) {
  await page.goto('http://127.0.0.1:5173/#/digital-life')
  await expect(page.locator('.dl-page')).toBeVisible()
  await expect(page.locator('.dl-inline-chat')).toBeVisible()
  await expect(page.locator('.dl-character-canvas.is-ready')).toBeVisible({
    timeout: 15_000,
  })
}

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }))
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1)
  expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.viewport + 1)
}

test('桌面布局、素材、设置、学习和喂食功能', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await preparePage(page)

  const pageErrors: string[] = []
  const failedDigitalLifeAssets: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('response', (response) => {
    if (
      response.url().includes('/digital-life/assets/') &&
      response.status() >= 400
    ) {
      failedDigitalLifeAssets.push(
        `${response.status()} ${response.url()}`,
      )
    }
  })

  await openDigitalLife(page)
  await page.waitForTimeout(400)

  const emotionCode = page.locator('.dl-emotion-line span')
  await expect(emotionCode).toHaveText('IDLE')
  await expect(page.locator('.dl-character-canvas')).toHaveAttribute(
    'aria-label',
    /轻轻眨眼/,
    { timeout: 8_000 },
  )
  await expect(emotionCode).toHaveText('IDLE')

  const canvasPixels = await page
    .locator('.dl-character-canvas')
    .evaluate((canvasElement) => {
      const canvas = canvasElement as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context || !canvas.width || !canvas.height) return 0
      const data = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      ).data
      let visible = 0
      const stride = Math.max(4, Math.floor(data.length / 25_000 / 4) * 4)
      for (let index = 3; index < data.length; index += stride) {
        if (data[index] > 12) visible += 1
      }
      return visible
    })
  expect(canvasPixels).toBeGreaterThan(500)
  expect(failedDigitalLifeAssets).toEqual([])
  expect(pageErrors).toEqual([])
  await expectNoHorizontalOverflow(page)

  const composerHeight = await page
    .locator('.dl-inline-composer-box')
    .evaluate((element) => element.getBoundingClientRect().height)
  expect(composerHeight).toBeLessThanOrEqual(48)
  await expect(page.locator('.dl-inline-chat-history')).toHaveCount(1)
  const historyScrollbar = await page
    .locator('.dl-inline-chat-history')
    .evaluate((element) => getComputedStyle(element).scrollbarWidth)
  expect(historyScrollbar).toBe('none')

  await page.screenshot({
    path: `${OUTPUT_DIR}/desktop-default.png`,
    fullPage: true,
  })

  await page.getByRole('button', { name: /系统配置/ }).click()
  await expect(page.locator('.dl-settings-panel')).toBeVisible()
  await page.screenshot({
    path: `${OUTPUT_DIR}/desktop-settings.png`,
    fullPage: true,
  })
  await page.getByTitle('关闭设置').click()
  await expect(page.locator('.dl-settings-panel')).toBeHidden()

  await page.getByRole('button', { name: /让她学习/ }).click()
  await expect(
    page.getByRole('button', { name: /正在陪她看书/ }),
  ).toBeVisible()
  await expect(page.locator('.dl-study-progress')).toContainText(/00:0[1-9]/)

  await page.reload()
  await openDigitalLife(page)
  await page.getByRole('button', { name: /喂她大白饭/ }).click()
  await expect(
    page.getByRole('button', { name: /正在慢慢吃饭/ }),
  ).toBeVisible()
  await expect(page.locator('.dl-feed-progress')).toBeVisible()
  await expect(page.locator('.dl-feed-progress')).not.toBeEmpty()
})

test('聊天发送、回复、气泡自动收起和新对话', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await preparePage(page)
  let startBody: unknown
  let chatBody: unknown

  await page.unroute('**/Api/**')
  await page.route('**/Api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^\/Api/, '')

    if (path === '/client/agents/home-assistant') {
      return json(route, { id: 108, name: '0i0助手', category: 1 })
    }

    if (path === '/client/conversations/start') {
      startBody = request.postDataJSON()
      return json(route, {
        id: 901,
        uuid: 'digital-life-audit-uuid',
        agent_id: 108,
        agent_name: '0i0助手',
        chat_mode: 'roleplay',
        title: '0i0助手',
      })
    }

    if (path === '/client/chat') {
      chatBody = request.postDataJSON()
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: [
          'event: start',
          'data: {"conversation_id":"digital-life-audit-uuid"}',
          '',
          'event: chunk',
          'data: {"content":"我记住了，会陪你一起看书的。","message_index":0}',
          '',
          'event: done',
          'data: {}',
          '',
        ].join('\n'),
      })
    }

    return json(route, null)
  })

  await openDigitalLife(page)
  const initialChatterClose = page.getByLabel('关闭这轮聊天气泡')
  if (await initialChatterClose.isVisible()) {
    await initialChatterClose.click()
  }

  const composer = page.getByPlaceholder('对图鲸鲸说点什么…')
  await composer.fill('记得我喜欢喝茶')
  await page.getByTitle('发送').click()

  await expect(page.locator('.dl-inline-chat-history')).toContainText(
    '我记住了，会陪你一起看书的。',
  )
  await expect.poll(() => startBody).toEqual({ agent_id: 108 })
  await expect.poll(() => chatBody).toMatchObject({
    uuid: 'digital-life-audit-uuid',
    message: '记得我喜欢喝茶',
  })

  const bubble = page.locator('.dl-chatter-bubble')
  await expect(bubble).toContainText('我记住了，会陪你一起看书的。')
  await page.screenshot({
    path: `${OUTPUT_DIR}/desktop-chat.png`,
    fullPage: true,
  })
  await expect(bubble).toBeHidden({ timeout: 10_000 })

  await page.getByTitle('开始新对话').click()
  await expect(page.locator('.dl-inline-chat-history')).not.toContainText(
    '记得我喜欢喝茶',
  )
})

test('窄屏布局和快捷操作', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 })
  await preparePage(page)
  await openDigitalLife(page)
  await page.waitForTimeout(400)

  await expect(page.locator('.dl-quick-actions')).toBeVisible()
  await expect(page.locator('.dl-side-panel')).toBeHidden()
  await expect(page.locator('.dl-inline-chat')).toBeVisible()
  await expectNoHorizontalOverflow(page)

  const layout = await page.evaluate(() => {
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const rect = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) return null
      const box = element.getBoundingClientRect()
      return {
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        left: box.left,
        width: box.width,
        height: box.height,
      }
    }
    return {
      viewport,
      chat: rect('.dl-inline-chat'),
      composer: rect('.dl-inline-composer-box'),
      quickActions: rect('.dl-quick-actions'),
    }
  })

  expect(layout.chat).not.toBeNull()
  expect(layout.composer).not.toBeNull()
  expect(layout.quickActions).not.toBeNull()
  expect(layout.chat!.left).toBeGreaterThanOrEqual(0)
  expect(layout.chat!.right).toBeLessThanOrEqual(layout.viewport.width + 1)
  expect(layout.chat!.bottom).toBeLessThanOrEqual(layout.viewport.height + 1)
  expect(layout.composer!.height).toBeLessThanOrEqual(48)
  expect(layout.quickActions!.right).toBeLessThanOrEqual(
    layout.viewport.width + 1,
  )

  await page.screenshot({
    path: `${OUTPUT_DIR}/mobile-default.png`,
    fullPage: true,
  })
})
