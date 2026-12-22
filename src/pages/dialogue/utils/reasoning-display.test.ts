import { describe, expect, it } from "vitest";

import { visibleReasoning } from "./reasoning-display";

describe("visibleReasoning", () => {
  it("keeps only the one real thought", () => {
    expect(
      visibleReasoning(
        "用户问「你是哪里人」。念一是AI，从空白被养成的，没有籍贯。但不要跳出角色说「我是AI」。可以含糊地、天真地说：我哪有什么老家呀。这个回答符合角色。保持短，一到两句。",
      ),
    ).toBe("念一是AI，从空白被养成的，没有籍贯。");
  });

  it("hides a note that is only about how to answer", () => {
    expect(
      visibleReasoning("爸说“还算你聪明”。顺着接一句，嘴硬一点。简短。"),
    ).toBe("");
  });
});
