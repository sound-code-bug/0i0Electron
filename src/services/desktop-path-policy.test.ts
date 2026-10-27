import { describe, expect, it } from "vitest";

import {
  assertDesktopPathAllowed,
  desktopDriveLetter,
} from "../../electron/main/desktop-path-policy";

describe("desktop path policy", () => {
  it("recognizes local drive letters", () => {
    expect(desktopDriveLetter("C:\\Users\\demo")).toBe("C");
    expect(desktopDriveLetter("h:/0i0/file.txt")).toBe("H");
    expect(desktopDriveLetter("\\\\?\\D:\\work\\file.txt")).toBe("D");
  });

  it("allows only user content folders on the C drive", () => {
    const allowed = [
      "C:\\Users\\demo\\Desktop",
      "C:\\Users\\demo\\Pictures",
      "C:\\Users\\demo\\Documents",
      "C:\\Users\\demo\\Downloads",
    ];
    expect(() =>
      assertDesktopPathAllowed("C:\\Users\\demo\\Desktop\\file.txt", allowed),
    ).not.toThrow();
    expect(() =>
      assertDesktopPathAllowed("c:/Users/demo/Pictures/photo.png", allowed),
    ).not.toThrow();
    expect(() =>
      assertDesktopPathAllowed("C:\\Users\\demo\\Documents\\report.md", allowed),
    ).not.toThrow();
  });

  it("permanently rejects C system directories", () => {
    const allowed = [
      "C:\\Users\\demo\\Desktop",
      "C:\\Users\\demo\\Pictures",
    ];
    for (const target of [
      "C:\\Windows\\win.ini",
      "C:\\Program Files\\app\\config.json",
      "C:\\ProgramData\\secret.txt",
      "C:\\Users\\demo\\AppData\\Roaming\\token.txt",
      "C:\\Users\\demo\\Desktop\\..\\AppData\\token.txt",
    ]) {
      expect(() => assertDesktopPathAllowed(target, allowed)).toThrow(
        "系统目录永久禁止",
      );
    }
  });

  it("allows other local drives but rejects network paths", () => {
    expect(() =>
      assertDesktopPathAllowed("H:\\0i0\\file.txt", []),
    ).not.toThrow();
    expect(() =>
      assertDesktopPathAllowed("D:\\work\\file.txt", []),
    ).not.toThrow();
    expect(() =>
      assertDesktopPathAllowed("\\\\server\\share\\file.txt", []),
    ).toThrow(
      "不能访问网络或设备路径",
    );
  });
});
