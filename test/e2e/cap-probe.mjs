import { chromium } from '@playwright/test'

/** 探测当前页面里存在哪些本地工具桥（浏览器里应该都缺） */
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://127.0.0.1:5174/')
await page.waitForTimeout(1500)
const caps = await page.evaluate(() => ({
  terminalTools: typeof window.terminalTools,
  desktopTools: typeof window.desktopTools,
  webTools: typeof window.webTools,
  electron: typeof window.electron,
}))
console.log(JSON.stringify(caps, null, 2))
await browser.close()
