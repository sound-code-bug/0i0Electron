import { useMemo, useState } from "react";
import { ChevronRight, FileText } from "lucide-react";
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
 *
 * 样式上不再是一张带边框和阴影的卡片：它和执行记录是同一类「过程信息」，
 * 做成同样的单行摘要，展开才看路径。之前一张大卡片夹在气泡和思考之间，
 * 视觉重量比正文还重，整段对话像被切成好几块。
 */
export default function FileChangeCard({
  tools,
  files: scannedFiles = [],
}: {
  tools?: ToolRecord[];
  /** 主进程回扫出来的本轮改动（脚本类工具只能靠这个） */
  files?: Array<{ path: string }>;
}) {
  const [open, setOpen] = useState(false);
  const toolFiles = useMemo(() => collectChangedFiles(tools), [tools]);
  const files = useMemo(() => {
    const merged = new Map<string, ChangedFile>();
    for (const file of toolFiles) {
      merged.set(file.path.replace(/\//g, "\\").toLowerCase(), file);
    }
    for (const file of scannedFiles) {
      // 本地记忆库是客户端自己写的，不是模型改的文件；主进程扫描已排除，
      // 这里再挡一层，避免旧版本主进程把关系快照/索引当成「已编辑」。
      if (/[\\/]0i0-memory[\\/]/i.test(file.path)) continue;
      const key = file.path.replace(/\//g, "\\").toLowerCase();
      if (merged.has(key)) continue;
      merged.set(key, { path: file.path, lines: 0, writes: 1 });
    }
    return [...merged.values()];
  }, [toolFiles, scannedFiles]);
  if (files.length === 0) return null;

  return (
    <div className="mt-1 flex w-full flex-col items-start">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex max-w-full select-none items-center gap-1.5 rounded-md py-1 pl-1.5 pr-1 text-[12px] font-medium leading-4 text-(--dlg-accent-text) transition-colors hover:bg-(--dlg-hover)/60 hover:text-(--dlg-text-muted)"
      >
        <FileText className="size-3 shrink-0 opacity-70" strokeWidth={1.9} aria-hidden="true" />
        <span className="shrink-0 tabular-nums">改动 {files.length} 个文件</span>
        <ChevronRight
          className={`size-3 shrink-0 opacity-50 transition-transform ${
            open ? "rotate-90" : ""
          }`}
        />
      </button>

      {open && (
        <ul className="mt-0.5 w-full space-y-0.5 pl-5">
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
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-left text-[11px] leading-[1.7] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover)/60 hover:text-(--dlg-text)"
              >
                <span className="min-w-0 flex-1 truncate">
                  {basename(file.path)}
                  <span className="ml-1.5 text-[10px] text-(--dlg-text-faint)">
                    {dirname(file.path)}
                  </span>
                </span>
                {file.lines > 0 && (
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-(--dlg-text-faint)">
                    {file.lines} 行
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
