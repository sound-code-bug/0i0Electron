import { chromium } from "playwright-core";
const EDGE = "C://Program Files (x86)//Microsoft//Edge//Application//msedge.exe";
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const page = await browser.newPage({ viewport: { width: 430, height: 60 } });
await page.setContent(`<body style="margin:0"><div style="width:1296px;height:808px;overflow:hidden;position:relative"><img src="file:///H:/0i0/0i0Electron/head-full.png" style="position:absolute;left:-405px;top:0"></div></body>`);
await page.waitForTimeout(400);
await page.screenshot({ path: "head-zoom.png" });
await browser.close();
