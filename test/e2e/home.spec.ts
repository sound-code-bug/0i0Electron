import { expect, test } from "@playwright/test";

const HOME_URL = "http://127.0.0.1:5175/#/";

test.use({ channel: "chrome" });

test("home page uses Tailwind utilities without legacy CSS classes", async ({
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
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(HOME_URL, { waitUntil: "networkidle" });

  await expect(
    page.getByRole("heading", { name: "今天想做什么？" }),
  ).toBeVisible();

  const legacyClasses = page.locator(
    ".workspace-canvas, .home-canvas, .home-simple, .home-glow, .home-stage, .home-mark, .home-hello, .home-sub, .home-composer-simple, .picker-panel",
  );
  await expect(legacyClasses).toHaveCount(0);

  const composer = page.locator("[data-home-composer]");
  const stage = composer.locator("xpath=..");
  const composerStyles = await composer.evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      borderRadius: styles.borderRadius,
      backgroundColor: styles.backgroundColor,
    };
  });
  const stageBox = await stage.boundingBox();

  expect(composerStyles.borderRadius).toBe("16px");
  expect(composerStyles.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(stageBox?.width).toBeLessThanOrEqual(680);

  const editor = page.locator(".editor-input");
  await page.getByRole("button", { name: "插入表情" }).click();
  await expect(editor).toContainText("🙂");

  await page.getByRole("button", { name: "清空内容" }).click();
  await expect(editor).toHaveText("");

  await editor.fill("测试");
  await expect(page.getByText("2 字")).toBeVisible();

  await page.getByRole("button", { name: "语音输入" }).click();
  const sendButton = page.locator('[data-slot="home-send-button"]');
  await expect(sendButton).toHaveAccessibleName("停止语音输入");
  await expect(sendButton).toHaveAttribute("aria-pressed", "true");

  await sendButton.click();
  await expect(sendButton).toHaveAccessibleName("发送消息");
  await expect(sendButton).toHaveAttribute("aria-pressed", "false");

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
});
