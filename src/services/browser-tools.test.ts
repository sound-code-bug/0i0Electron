import { afterEach, describe, expect, it } from "vitest";
import {
  BROWSER_TOOLS,
  executeBrowserTool,
  isBrowserToolRequest,
  registerBrowserCallbacks,
} from "./browser-tools";
import {
  resetBrowserControl,
  takeOverBrowser,
} from "./browser-control";

afterEach(() => {
  registerBrowserCallbacks(null);
  resetBrowserControl("test cleanup");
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

  it("requires opening a named site before its internal search", () => {
    const searchTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "browser_search",
    );
    const openTool = BROWSER_TOOLS.find(
      (tool) => tool.function.name === "open_webpage",
    );

    expect(searchTool?.function.description).toContain(
      "必须先 open_webpage 打开指定站点首页",
    );
    expect(searchTool?.function.description).toContain(
      "禁止调用本工具直接搜全网",
    );
    expect(openTool?.function.description).toContain(
      "必须先用本工具打开对应站点首页",
    );
  });
});

describe("browser_search execution", () => {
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
