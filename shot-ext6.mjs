import { chromium } from "playwright-core";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1296, height: 808 } });

const user = {
  id: 1, uid: 10001, account: "ada", user_nickname: "Ada", avatar: "",
  points: 128430, member_level: 2, created_at: "2023-05-01T00:00:00Z",
  mobile: "186****1111", email: "ada@example.com", wechat_bound: true,
};
await ctx.addInitScript(() => {
  const u = {
    id: 1, uid: 10001, account: "ada", user_nickname: "Ada", avatar: "",
    points: 128430, member_level: 2, created_at: "2023-05-01T00:00:00Z",
    mobile: "186****1111", email: "ada@example.com", wechat_bound: true,
  };
  localStorage.setItem("auth:session", JSON.stringify({ state: { user: u, userInfo: u }, version: 0 }));
  localStorage.setItem("haoka:client_token", "probe");
});

const rows = [
  ["会议纪要整理", "把零散对话整理成结构化会议纪要：结论、待办、责任人，一次输出。", "skill", "efficiency", 12800, "0i0", true],
  ["周报生成器", "按项目与时间汇总本周进展，生成可直接发送的周报草稿。", "skill", "writing", 8600, "Ada", false],
  ["竞品调研", "抓取竞品公开页面，整理功能与定价对比表。", "tool", "research", 5400, "Ada", false],
  ["邮件润色", "把口语化草稿改写成得体的商务邮件，保留原意。", "skill", "writing", 3900, "0i0", true],
  ["数据看板解读", "读取表格与图表，用中文说明关键变化与可能原因。", "tool", "analytics", 3100, "Ada", false],
  ["知识库问答", "基于团队文档回答内部问题，并给出出处。", "skill", "knowledge", 2400, "0i0", true],
  ["PPT 大纲", "把一段需求拆成 8 页幻灯片结构与每页要点。", "skill", "writing", 2100, "Ada", false],
  ["接口调试", "按 OpenAPI 文档生成请求示例并校验返回结构。", "tool", "code", 1600, "Ada", false],
];
const skills = rows.map(([name, description, type, category, count, owner, official], i) => ({
  id: i + 1,
  name,
  display_name: name,
  call_name: ["meeting_notes", "weekly_report", "competitor_scan", "email_polish", "dashboard_read", "kb_qa", "ppt_outline", "api_debug"][i],
  description,
  remark: description,
  extension_type: type,
  category,
  source: official ? "builtin" : "custom",
  installed_count: count,
  rating: 4.9 - i * 0.1,
  version: "1.0.0",
  owner,
  tags: [],
  owned: owner === "Ada",
  is_enabled: i === 0,
  extension_key: `k${i}`,
}));

await ctx.route("**/Api/**", async (route) => {
  const url = route.request().url();
  let body;
  if (/client\/users\/info/.test(url)) body = { status: 200, info: "ok", data: user };
  else if (/client\/skills/i.test(url)) body = { status: 200, info: "ok", data: { data: [] } };
  else if (/extension/i.test(url)) body = { status: 200, info: "ok", data: { data: skills } };
  else body = { status: 200, info: "ok", data: { data: [], records: [], points: 128430 } };
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
});

const page = await ctx.newPage();
await page.goto("http://127.0.0.1:5174/#/extensions", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(5000);
await page.screenshot({ path: "H:/0i0/.ui-check/ext6-light.png" });
await page.emulateMedia({ colorScheme: "dark" });
await page.waitForTimeout(800);
await page.screenshot({ path: "H:/0i0/.ui-check/ext6-dark.png" });
console.log("done");
await browser.close();
