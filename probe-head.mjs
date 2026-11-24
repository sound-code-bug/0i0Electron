import { chromium } from "playwright-core";
const EDGE = "C://Program Files (x86)//Microsoft//Edge//Application//msedge.exe";
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1296, height: 808 } });
await ctx.addInitScript(() => {
  const u = { id: 1, uid: 10001, account: "ada", user_nickname: "Ada", avatar: "" };
  localStorage.setItem("auth:session", JSON.stringify({ state: { user: u, userInfo: u }, version: 0 }));
  localStorage.setItem("haoka:client_token", "probe");
  localStorage.setItem("haoka:client_token_expire", String(Date.now() + 86400000));
});
const messages = [];
for (let i = 0; i < 6; i++) messages.push({ id: 100+i, role: i%2?"assistant":"user", content: `消息 ${i+1}`, msg_type: "text", created_at: `2026-11-23 12:0${i}:00` });
await ctx.route("**/Api/**", (route) => {
  const url = route.request().url();
  const json = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
  if (url.includes("/messages")) return json({ status: 200, data: { messages, has_more: false, next_before_id: null } });
  if (url.includes("/client/conversations")) return json({ status: 200, data: { data: [{ uuid: "conv-1", conv_type: 1, agent_id: 12, title: "Laravel 队列排查", agent_name: "0i0", last_message_at: "2026-11-23 12:00:00" }], iTotalDisplayRecords: 1 } });
  if (url.includes("/client/characters") || url.includes("/client/agents")) return json({ status: 200, data: [{ id: 12, name: "0i0", agent_name: "0i0", avatar: "", color: "#6366F1", tagline: "本地助手", status: "在线", emotion: "" }] });
  return json({ status: 200, data: {} });
});
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:5299/#/dialogue?uuid=conv-1", { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
const out = await page.evaluate(() => {
  const headers = [...document.querySelectorAll("header")];
  const h = headers.find((el) => el.textContent?.includes("0i0"));
  if (!h) return { headers: headers.map(x=>x.textContent?.slice(0,20)) };
  const r = h.getBoundingClientRect();
  const kids = [...h.children].map((c) => {
    const cr = c.getBoundingClientRect();
    return { tag: c.tagName, cls: c.className.slice(0, 60), x: Math.round(cr.x - r.x), w: Math.round(cr.width), h: Math.round(cr.height), text: c.textContent?.trim().slice(0, 24) };
  });
  const cs = getComputedStyle(h);
  return { header: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), padding: cs.padding, gap: cs.gap }, kids };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
