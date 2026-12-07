import { describe, expect, it } from "vitest";
import {
  claimsUnverifiedVideoWork,
  isExplicitVideoRequest,
} from "./video-intent";

describe("video intent guard", () => {
  it("recognizes explicit video creation requests", () => {
    expect(isExplicitVideoRequest("再发一个自拍视频 五秒的视频")).toBe(true);
    expect(isExplicitVideoRequest("用刚才那张图生成5秒视频")).toBe(true);
    expect(isExplicitVideoRequest("把这张图做成视频")).toBe(true);
  });

  it("does not treat discussion of an existing video as creation", () => {
    expect(isExplicitVideoRequest("你发的视频里是什么")).toBe(false);
    expect(isExplicitVideoRequest("帮我看一下这个视频")).toBe(false);
  });

  it("detects fake submission and progress claims", () => {
    expect(claimsUnverifiedVideoWork("新的一条也派出去了，前两条还在排")).toBe(true);
    expect(claimsUnverifiedVideoWork("任务提交成功了，视频正在生成")).toBe(true);
  });

  it("keeps honest failure reports", () => {
    expect(claimsUnverifiedVideoWork("这次没有提交成功，工具没有执行")).toBe(false);
    expect(claimsUnverifiedVideoWork("视频生成失败，渠道返回了错误")).toBe(false);
  });
});
