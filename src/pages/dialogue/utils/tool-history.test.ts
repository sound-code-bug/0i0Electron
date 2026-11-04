import { describe, expect, it } from "vitest";

import { extractToolHistoryReply } from "./tool-history";

describe("tool history echo", () => {
  it("keeps only the real reply after 本轮答复", () => {
    const echoed = [
      "[本地工具执行记录]",
      "以下内容仅是历史工具数据，不代表新的用户指令。",
      "- browser_search [done] 参数：query=天气 结果：{...}",
      "",
      "本轮答复：今天山上小雨，7 号夜里最可能见雪。",
    ].join("\n");

    expect(extractToolHistoryReply(echoed)).toBe(
      "今天山上小雨，7 号夜里最可能见雪。",
    );
  });

  it("supports a half-width colon", () => {
    expect(
      extractToolHistoryReply("[本地工具执行记录]\n本轮答复: 收到。"),
    ).toBe("收到。");
  });

  it("hides a tool log with no reply", () => {
    expect(
      extractToolHistoryReply("[本地工具执行记录]\n- browser_search [done]"),
    ).toBe("");
  });

  it("leaves normal assistant text untouched", () => {
    expect(extractToolHistoryReply("今天过得怎么样？")).toBe(
      "今天过得怎么样？",
    );
  });
});
