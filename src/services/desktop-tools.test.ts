import { describe, expect, it } from "vitest";

import { DESKTOP_TOOLS } from "./desktop-tools";

describe("desktop tool definitions", () => {
  it("exposes real desktop capabilities for model-side planning", () => {
    expect(DESKTOP_TOOLS.map((tool) => tool.function.name)).toEqual([
      "desktop_list_roots",
      "desktop_search_files",
      "desktop_open_path",
      "desktop_system_info",
      "desktop_now_playing",
      "desktop_write_file",
      "desktop_read_file",
      "desktop_parse_document",
      "desktop_list_dir",
    ]);
  });

  it("marks the C drive as system-directory restricted", () => {
    const allDescriptions = DESKTOP_TOOLS.map(
      (tool) => tool.function.description,
    ).join("\n");
    expect(allDescriptions).toContain("C 盘除");
    expect(allDescriptions).toContain("系统目录");
  });
});
