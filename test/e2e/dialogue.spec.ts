import { expect, test } from "@playwright/test";

const DIALOGUE_URL = "http://127.0.0.1:5175/#/dialogue";

test.use({ channel: "chrome" });

test.describe("dialogue workspace", () => {
  test("search, clear, create and send flows work with vector icon controls", async ({
    page,
  }) => {
    await page.goto(DIALOGUE_URL, { waitUntil: "networkidle" });

    const sidebarToggle = page.getByRole("button", {
      name: "常显会话列表",
    });
    await expect(sidebarToggle.locator("svg")).toBeVisible();
    const streamButton = page.getByRole("button", { name: "流式对话" });
    const streamButtonBefore = await streamButton.boundingBox();
    await sidebarToggle.click();
    await page.waitForTimeout(550);
    const streamButtonAfter = await streamButton.boundingBox();
    expect(streamButtonAfter!.x).toBeGreaterThan(
      streamButtonBefore!.x + 250,
    );

    const search = page.getByRole("textbox", { name: "搜索会话" });
    await search.fill("群聊");
    await expect(page.getByText("雨夜列车 · 群聊")).toBeVisible();
    await expect(page.getByText("没有匹配的会话")).toHaveCount(0);

    const clearSearch = page.getByRole("button", { name: "清除搜索" });
    await expect(clearSearch.locator("svg")).toBeVisible();
    await clearSearch.click();
    await expect(search).toHaveValue("");

    const sidebar = page.locator('aside[aria-label="会话列表"]');
    await page.getByRole("button", { name: "收起会话列表" }).click();
    await expect(sidebar).toHaveAttribute("aria-hidden", "true");
    await expect(
      page.getByRole("button", { name: "常显会话列表" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "常显会话列表" }).click();
    const createConversation = page.getByRole("button", { name: "新建会话" });
    await expect(createConversation.locator("svg")).toBeVisible();
    await createConversation.click();
    await expect(page.getByText("开始一段新的对话。")).toBeVisible();

    const composer = page.getByPlaceholder(/以「旅人」的身份对 苏晚晴 说/);
    await composer.fill("E2E 消息");
    await page.waitForTimeout(650);
    const clearInput = page.getByRole("button", { name: "清空输入" });
    await expect(clearInput.locator("svg")).toBeVisible();
    const expandedWidth = (await composer.boundingBox())!.width;
    await clearInput.click();
    await expect(composer).toHaveValue("");
    await page.waitForTimeout(650);
    await expect
      .poll(async () => (await composer.boundingBox())!.width)
      .toBeGreaterThanOrEqual(expandedWidth);

    await composer.fill("E2E 消息");
    const sendButton = page.getByRole("button", { name: "发送消息" });
    await expect(sendButton.locator("svg")).toBeVisible();
    await sendButton.click();
    await expect(composer).toHaveValue("");
    await expect(
      page.getByLabel("对话消息").getByText("E2E 消息"),
    ).toBeVisible();
  });

  test("composer stays inside narrow viewports without page overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(DIALOGUE_URL, { waitUntil: "networkidle" });

    const composer = page.getByPlaceholder(/或自由说点什么/);
    const composerBox = await composer.boundingBox();
    expect(composerBox).not.toBeNull();
    expect(composerBox!.x).toBeGreaterThanOrEqual(0);
    expect(composerBox!.x + composerBox!.width).toBeLessThanOrEqual(390);

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test("voice input gives the send control a selected stop state", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      class MockSpeechRecognition {
        lang = "";
        interimResults = false;
        continuous = false;
        onresult: ((event: unknown) => void) | null = null;
        onerror: (() => void) | null = null;
        onend: (() => void) | null = null;

        start() {}

        stop() {
          this.onend?.();
        }
      }

      Object.assign(window, {
        SpeechRecognition: MockSpeechRecognition,
        webkitSpeechRecognition: MockSpeechRecognition,
      });
    });
    await page.goto(DIALOGUE_URL, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "语音输入" }).click();
    const stopVoice = page.locator('[data-slot="dialogue-send-button"]');
    await expect(stopVoice).toHaveAccessibleName("停止语音输入");
    await expect(stopVoice).toHaveAttribute("aria-pressed", "true");
    await expect(stopVoice.locator("svg.fill-current")).toBeVisible();

    await stopVoice.click();
    await expect(
      page.getByRole("button", { name: "语音输入" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "发送消息" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("dialogue interaction stays within the smoke-test performance budget", async ({
    page,
  }) => {
    await page.goto(DIALOGUE_URL, { waitUntil: "networkidle" });

    const startedAt = Date.now();
    const search = page.getByRole("textbox", { name: "搜索会话" });
    await page.getByRole("button", { name: "常显会话列表" }).click();
    await search.fill("群聊");
    await expect(page.getByText("雨夜列车 · 群聊")).toBeVisible();
    expect(Date.now() - startedAt).toBeLessThan(1500);

    const metrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming | undefined;
      return {
        domContentLoaded: navigation?.domContentLoadedEventEnd ?? 0,
        domNodes: document.querySelectorAll("*").length,
      };
    });

    expect(metrics.domContentLoaded).toBeLessThan(5000);
    expect(metrics.domNodes).toBeLessThan(800);
  });
});
