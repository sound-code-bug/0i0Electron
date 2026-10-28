import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import TerminalQuickPanel from "./TerminalQuickPanel";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TerminalQuickPanel", () => {
  it("renders the local terminal controls when open", () => {
    vi.stubGlobal("window", {
      terminalTools: {
        tool: vi.fn(),
        cancel: vi.fn(),
      },
      localStorage: {
        getItem: vi.fn(() => "auto"),
        setItem: vi.fn(),
      },
    });

    const html = renderToStaticMarkup(
      <TerminalQuickPanel open onClose={() => {}} />,
    );

    expect(html).toContain("本地终端");
    expect(html).toContain("输入本机命令");
    expect(html).toContain("运行");
  });

  it("renders nothing while closed", () => {
    expect(
      renderToStaticMarkup(
        <TerminalQuickPanel open={false} onClose={() => {}} />,
      ),
    ).toBe("");
  });
});
