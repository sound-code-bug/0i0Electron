import { describe, expect, it } from "vitest";

import { DESKTOP_TOOLS } from "./desktop-tools";

describe("desktop tool definitions", () => {
  it("exposes real desktop capabilities for model-side planning", () => {
    expect(DESKTOP_TOOLS.map((tool) => tool.function.name)).toEqual([
      "desktop_write_file",
      "desktop_read_file",
      "desktop_parse_document",
      "desktop_list_dir",
    ]);
  });
});
