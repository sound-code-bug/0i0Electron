import { useMemo } from "react";
import { FileText } from "lucide-react";
import { message } from "@/components/ui/message";
import type { ToolRecord } from "../types";

/** 会真正改动用户磁盘文件的工具。新增写入类工具时加到这里。 */
const WRITE_TOOL_NAMES = new Set(["desktop_write_file"]);

interface ChangedFile {
  /** 完整路径（优先用工具返回的绝对路径，拿不到就退回参数里的 path） */
  path: string;
  /** 写入内容的行数，用于展示体量 */
  lines: number;
  /** 同一文件本轮被写了几次 */
  writes: number;
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

function dirname(path: string): string {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index > 0 ? path.slice(0, index) : "";
}

function readArg(args: string): { path?: string; content?: string } {
  try {
    const parsed = JSON.parse(args || "{}") as {
      path?: unknown;
      content?: unknown;
    };
    return {
      path: typeof parsed.path === "string" ? parsed.path : undefined,
      content: typeof parsed.content === "string" ? parsed.content : undefined,
    };
  } catch {
    return {};
  }
}

function collectChangedFiles(tools: ToolRecord[] | undefined): ChangedFile[] {
  if (!tools?.length) return [];
  const byPath = new Map<string, ChangedFile>();
  for (const tool of tools) {
    if (!WRITE_TOOL_NAMES.has(tool.name)) continue;
    if (tool.status === "running") continue;
    const { path, content } = readArg(tool.args);
    /*
     * 结果里通常带写入后的绝对路径（open-path 的容错也依赖它）；
     * 拿不到就退回参数里的路径，至少让用户知道动了哪个文件。
     */
    const resultPath = tool.result?.match(/[A-Za-z]:\\[^\s"']+/)?.[0];
    const filePath = resultPath ?? path;
    if (!filePath) continue;
    const key = filePath.replace(/\//g, "\\").toLowerCase();
    const lines = content ? content.split("\n").length : 0;
    const existing = byPath.get(key);
    if (existing) {
      existing.writes += 1;
      existing.lines = Math.max(existing.lines, lines);
      continue;
    }
    byPath.set(key, { path: filePath, lines, writes: 1 });
  }
  return [...byPath.values()];
}

/**
 * 一轮结束后列出这轮真正写过的文件。
 *
 * 不做 diff：工具只回传写入后的内容，没有旧内容可比，硬算加删行只会骗人。
 * 这里给的是「改了哪些文件、多大体量」，点一下复制完整路径。
 */
export default function FileChangeCard({
  tools,
  files: scannedFiles = [],
}: {
  tools?: ToolRecord[];
  /** 主进程回扫出来的本轮改动（脚本类工具只能靠这个） */
  files?: Array<{ path: string }>;
}) {
  const toolFiles = useMemo(() => collectChangedFiles(tools), [tools]);
  const files = useMemo(() => {
    const merged = new Map<string, ChangedFile>();
    for (const file of toolFiles) {
      merged.set(file.path.replace(/\//g, "\\").toLowerCase(), file);
    }
    for (const file of scannedFiles) {
      const key = file.path.replace(/\//g, "\\").toLowerCase();
      if (merged.has(key)) continue;
      merged.set(key, { path: file.path, lines: 0, writes: 1 });
    }
    return [...merged.values()];
  }, [toolFiles, scannedFiles]);
  if (files.length === 0) return null;

  return (
    <div className="mb-2 mt-2 rounded-xl border border-(--dlg-border) bg-(--dlg-panel)/70 shadow-[0_10px_28px_-24px_rgba(0,0,0,0.6)]">
      <div className="flex items-center gap-2 border-b border-(--dlg-border) px-3 py-2">
        <span className="flex size-5 items-center justify-center rounded-md bg-(--dlg-hover) text-(--color-accent-text)">
          <FileText className="size-3" aria-hidden="true" />
        </span>
        <span className="text-[11.5px] font-medium text-(--dlg-text)">
          已编辑 {files.length} 个文件
        </span>
      </div>
      <ul className="divide-y divide-(--dlg-border)">
        {files.map((file) => (
          <li key={file.path}>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(file.path)
                  .then(() => message.success("路径已复制"))
                  .catch(() => message.warning("复制失败"));
              }}
              title={`点击复制路径：${file.path}`}
              className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-(--dlg-hover)"
            >
              <span className="min-w-0 flex-1 truncate text-[12px] text-(--dlg-text)">
                {basename(file.path)}
                <span className="ml-1.5 text-[10.5px] text-(--dlg-text-faint)">
                  {dirname(file.path)}
                </span>
              </span>
              {file.lines > 0 && (
                <span className="shrink-0 font-mono text-[10.5px] text-(--dlg-text-muted)">
                  {file.lines} 行
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
