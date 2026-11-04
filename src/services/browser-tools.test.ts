import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BROWSER_TOOLS,
  buildSiteSearchUrl,
  executeBrowserTool,
  isBrowserToolRequest,
  registerBrowserCallbacks,
  resetBrowserToolTarget,
} from "./browser-tools";
import {
  resetBrowserControl,
  takeOverBrowser,
} from "./browser-control";

afterEach(() => {
  registerBrowserCallbacks(null);
  resetBrowserControl("test cleanup");
  resetBrowserToolTarget();
  vi.unstubAllGlobals();
});

describe("browser tool planning", () => {
  it("detects a sidebar tutorial search request", () => {
    expect(isBrowserToolRequest("在侧边栏 找一个 ai短剧的教程")).toBe(true);
  });

  it("exposes browser_search to the model", () => {
    expect(
      BROWSER_TOOLS.some((tool) => tool.function.name === "browser_search"),
    ).toBe(true);
  });

  it("exposes the AI desktop browser tool", () => {
    expect(
      BROWSER_TOOLS.some(
        (tool) => tool.function.name === "open_desktop_browser",
      ),
    ).toBe(true);
  });

  it("requires opening a named site before its internal search", () => {
    const searchTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "browser_search",
    );
    const openTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "open_webpage",
    );

    expect(searchTool?.function.description).toContain("site_url");
    expect(openTool?.function.description).toContain(
      "必须先用本工具打开对应站点首页",
    );
  });

  it("exposes submit and visible-text targeting for dynamic pages", () => {
    const typeTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "browser_type",
    );
    const clickTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "browser_click",
    );

    expect(typeTool?.function.parameters.properties).toHaveProperty("submit");
    expect(clickTool?.function.parameters.properties).toHaveProperty("text");
  });

  it("builds stable Xiaohongshu and Baidu search URLs", () => {
    expect(
      buildSiteSearchUrl("https://www.xiaohongshu.com", "风光"),
    ).toBe(
      "https://www.xiaohongshu.com/search_result?keyword=" +
        encodeURIComponent("风光") +
        "&source=web_search_result_notes",
    );
    expect(buildSiteSearchUrl("https://www.baidu.com", "风光")).toBe(
      "https://www.baidu.com/s?wd=" + encodeURIComponent("风光"),
    );
  });
});

describe("browser_search execution", () => {
  it("routes follow-up browser tools through the desktop Edge session", async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { mode: "desktop" } })
      .mockResolvedValueOnce({ ok: true, data: { items: [] } });
    vi.stubGlobal("window", {
      externalBrowser: { execute },
    });

    await executeBrowserTool({
      tool_call_id: "call-desktop-open",
      name: "open_desktop_browser",
      arguments: JSON.stringify({ url: "https://example.com" }),
    });
    await executeBrowserTool({
      tool_call_id: "call-desktop-snapshot",
      name: "browser_snapshot",
      arguments: "{}",
    });

    expect(execute).toHaveBeenNthCalledWith(1, "open", {
      url: "https://example.com",
    });
    expect(execute).toHaveBeenNthCalledWith(2, "snapshot", {});
  });

  it("waits for sidebar navigation before reporting success", async () => {
    let finishNavigation: (() => void) | null = null;
    let navigationFinished = false;
    registerBrowserCallbacks({
      sidebar() {
        return new Promise<void>((resolve) => {
          finishNavigation = () => {
            navigationFinished = true;
            resolve();
          };
        });
      },
      async evalJs() {
        return null;
      },
    });

    const pending = executeBrowserTool({
      tool_call_id: "call-open-wait",
      name: "open_webpage",
      arguments: JSON.stringify({ url: "https://www.xiaohongshu.com" }),
    });
    await Promise.resolve();

    expect(navigationFinished).toBe(false);
    finishNavigation?.();
    const result = await pending;
    expect(navigationFinished).toBe(true);
    expect(JSON.parse(result.content)).toMatchObject({ ok: true });
  });

  it("opens an encoded search result page in the sidebar", async () => {
    const openedUrls: string[] = [];
    registerBrowserCallbacks({
      sidebar(url) {
        openedUrls.push(url);
      },
      async evalJs() {
        return null;
      },
    });

    const result = await executeBrowserTool({
      tool_call_id: "call-1",
      name: "browser_search",
      arguments: JSON.stringify({ query: "AI 短剧 教程" }),
    });

    const expectedUrl =
      "https://www.bing.com/search?q=" +
      encodeURIComponent("AI 短剧 教程");
    expect(openedUrls).toEqual([expectedUrl]);
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      data: {
        mode: "sidebar",
        query: "AI 短剧 教程",
        url: expectedUrl,
      },
    });
  });

  it("returns the loaded page text together with open_webpage", async () => {
    registerBrowserCallbacks({
      sidebar() {},
      async evalJs(script) {
        expect(script).toContain("document.body");
        return JSON.stringify({
          ok: true,
          data: {
            url: "https://example.com/weather",
            title: "天气",
            description: "页面描述",
            text: "PAGE_TEXT_WITH_DATA",
          },
        });
      },
    });

    const result = await executeBrowserTool({
      tool_call_id: "call-open-read",
      name: "open_webpage",
      arguments: JSON.stringify({ url: "https://example.com/weather" }),
    });

    const payload = JSON.parse(result.content);
    expect(payload.ok).toBe(true);
    expect(payload.data.page).toMatchObject({
      title: "天气",
      text: "PAGE_TEXT_WITH_DATA",
    });
  });

  it("opens the platform search URL instead of clicking a dynamic search button", async () => {
    const openedUrls: string[] = [];
    registerBrowserCallbacks({
      sidebar(url) {
        openedUrls.push(url);
      },
      async evalJs() {
        return null;
      },
    });

    const result = await executeBrowserTool({
      tool_call_id: "call-site-search",
      name: "browser_search",
      arguments: JSON.stringify({
        site_url: "小红书",
        query: "风光",
      }),
    });

    expect(openedUrls).toEqual([
      "https://www.xiaohongshu.com/search_result?keyword=" +
        encodeURIComponent("风光") +
        "&source=web_search_result_notes",
    ]);
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      data: {
        mode: "site",
        query: "风光",
        site_url: "https://www.xiaohongshu.com",
      },
    });
  });

});

describe("browser control ownership", () => {
  it("does not execute page actions while the user controls the browser", async () => {
    let executed = false;
    registerBrowserCallbacks({
      sidebar() {},
      async evalJs() {
        executed = true;
        return null;
      },
    });
    takeOverBrowser("user takeover");

    const result = await executeBrowserTool({
      tool_call_id: "call-2",
      name: "browser_click",
      arguments: JSON.stringify({ selector: "#submit" }),
    });

    expect(executed).toBe(false);
    expect(JSON.parse(result.content)).toMatchObject({
      ok: false,
      error: { code: "BROWSER_USER_CONTROL" },
    });
  });
});
