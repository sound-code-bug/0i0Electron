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

  it("allows user files anywhere outside system directories on C", () => {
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
    // 项目目录、用户自建目录也属于「非系统文件」，不再被六个文件夹限制。
    expect(() =>
      assertDesktopPathAllowed("C:\\Users\\demo\\Projects\\app.ts", allowed),
    ).not.toThrow();
    expect(() =>
      assertDesktopPathAllowed("C:\\Projects\\notes.txt", allowed),
    ).not.toThrow();
  });

  it("rejects C system, cache and credential directories", () => {
    const allowed = [
      "C:\\Users\\demo\\Desktop",
      "C:\\Users\\demo\\Pictures",
    ];
    for (const target of [
      "C:\\Windows\\win.ini",
      "C:\\Windows.old\\backup.txt",
      "C:\\Program Files\\app\\config.json",
      "C:\\ProgramData\\secret.txt",
      "C:\\$Recycle.Bin\\deleted.txt",
      "C:\\System Volume Information\\index.txt",
      "C:\\Users\\demo\\AppData\\Roaming\\token.txt",
      "C:\\Users\\demo\\.ssh\\id_rsa",
      "C:\\Users\\demo\\.aws\\credentials",
      "C:\\Users\\demo\\Desktop\\..\\AppData\\token.txt",
      "C:\\Users\\demo\\NTUSER.DAT",
    ]) {
      expect(() => assertDesktopPathAllowed(target, allowed)).toThrow(
        "不可访问",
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
