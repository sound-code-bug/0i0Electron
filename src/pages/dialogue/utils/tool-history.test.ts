import { describe, expect, it } from "vitest";

import { extractToolHistoryReply } from "./tool-history";

describe("extractToolHistoryReply", () => {
  it("keeps a normal reply unchanged", () => {
    expect(extractToolHistoryReply("行，那我不挑了。")).toBe("行，那我不挑了。");
  });

  it("keeps only the reply after a tool-history prefix", () => {
    expect(
      extractToolHistoryReply(
        "[本地工具执行记录]\n- browser_search [done]\n本轮答复：查到了。",
      ),
    ).toBe("查到了。");
  });

  it("drops internal text that appears before the tool-history prefix", () => {
    expect(
      extractToolHistoryReply(
        "（更早的工具调用记录已省略。如仍需要这些信息，请重新调用对应工具查询。）" +
          "[本地工具执行记录]\n本轮答复：行，那我不挑了。",
      ),
    ).toBe("行，那我不挑了。");
  });

  it("hides a tool-history block without a reply", () => {
    expect(
      extractToolHistoryReply(
        "[本地工具执行记录]\n- browser_search [done]",
      ),
    ).toBe("");
  });
});
