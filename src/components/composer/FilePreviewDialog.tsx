import { useEffect, useMemo, useState } from "react";
import { AlignLeft, FileText, Loader2, Table2, X } from "lucide-react";
import {
  getChatFilePreview,
  type ChatFilePreview,
} from "@/services/api/client-chat";
import { parseDelimitedPreview } from "./delimited-preview";

interface FilePreviewDialogProps {
  fileId: number;
  fallbackName?: string;
  onClose: () => void;
}

function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export default function FilePreviewDialog({
  fileId,
  fallbackName = "文件预览",
  onClose,
}: FilePreviewDialogProps) {
  const [preview, setPreview] = useState<ChatFilePreview | null>(null);
  const [error, setError] = useState("");
  const [viewMode, setViewMode] = useState<"table" | "text">("table");

  useEffect(() => {
    let active = true;
    setPreview(null);
    setError("");
    setViewMode("table");
    void getChatFilePreview(fileId)
      .then((result) => {
        if (active) setPreview(result);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "附件预览加载失败");
        }
      });

    return () => {
      active = false;
    };
  }, [fileId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const name = preview?.name || fallbackName;
  const size = formatFileSize(preview?.size ?? 0);
  const table = useMemo(
    () =>
      preview
        ? parseDelimitedPreview(preview.content, preview.extension)
        : null,
    [preview],
  );
  const showTable = Boolean(table && viewMode === "table");
  const columnName = (index: number) => {
    let value = index + 1;
    let name = "";
    while (value > 0) {
      const remainder = (value - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      value = Math.floor((value - 1) / 26);
    }
    return name;
  };

  return (
    <aside
        role="dialog"
        aria-modal="false"
        aria-label={`预览 ${name}`}
        className="fixed inset-y-0 right-0 z-[70] flex w-[min(620px,calc(100vw-24px))] flex-col overflow-hidden border-l border-(--dlg-border) bg-(--dlg-bg) shadow-[-12px_0_40px_rgba(0,0,0,0.28)]"
      >
        <div className="flex items-center gap-3 border-b border-(--dlg-border) px-4 py-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-(--dlg-accent-text)/10 text-(--dlg-accent-text)">
            <FileText className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-(--dlg-text)">
              {name}
            </div>
            <div className="mt-0.5 text-[10px] text-(--dlg-text-muted)">
              {[preview?.extension?.toUpperCase(), size]
                .filter(Boolean)
                .join(" · ") || "正在读取文件信息"}
            </div>
          </div>
          {table && (
            <div className="flex shrink-0 items-center rounded-lg border border-(--dlg-border) bg-(--dlg-surface) p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors ${
                  viewMode === "table"
                    ? "bg-(--dlg-bg) text-(--dlg-text)"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text)"
                }`}
              >
                <Table2 className="size-3.5" />
                表格
              </button>
              <button
                type="button"
                onClick={() => setViewMode("text")}
                className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors ${
                  viewMode === "text"
                    ? "bg-(--dlg-bg) text-(--dlg-text)"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text)"
                }`}
              >
                <AlignLeft className="size-3.5" />
                文本
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭预览"
            title="关闭预览"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            <X className="size-4" />
          </button>
        </div>

        {!preview && !error && (
          <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-(--dlg-text-muted)">
            <Loader2 className="size-4 animate-spin" />
            正在加载预览…
          </div>
        )}

        {error && (
          <div className="flex min-h-48 items-center justify-center px-6 text-center text-sm text-red-500">
            {error}
          </div>
        )}

        {preview && (
          <>
            {preview.truncated && (
              <div className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-600">
                文件内容较长，预览仅显示前 {preview.content_chars.toLocaleString()} 个字符。
              </div>
            )}
            {showTable && table ? (
              <div className="min-h-0 flex-1 overflow-auto bg-(--dlg-surface)">
                <table className="min-w-full border-separate border-spacing-0 text-[11px]">
                  <thead>
                    <tr>
                      <th className="sticky left-0 top-0 z-30 h-8 min-w-10 border-b border-r border-(--dlg-border) bg-(--dlg-hover) px-2 text-center font-medium text-(--dlg-text-faint)">
                        #
                      </th>
                      {Array.from({ length: table.columnCount }, (_, index) => (
                        <th
                          key={index}
                          className="sticky top-0 z-20 h-8 min-w-28 border-b border-r border-(--dlg-border) bg-(--dlg-hover) px-2 text-center font-medium text-(--dlg-text-muted)"
                        >
                          {columnName(index)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, rowIndex) => (
                      <tr key={rowIndex} className="group">
                        <th className="sticky left-0 z-10 border-b border-r border-(--dlg-border-soft) bg-(--dlg-surface-strong) px-2 py-1.5 text-center font-normal tabular-nums text-(--dlg-text-faint) group-hover:bg-(--dlg-hover)">
                          {rowIndex + 1}
                        </th>
                        {Array.from(
                          { length: table.columnCount },
                          (_, columnIndex) => (
                            <td
                              key={columnIndex}
                              title={row[columnIndex] ?? ""}
                              className="max-w-[260px] overflow-hidden text-ellipsis whitespace-nowrap border-b border-r border-(--dlg-border-soft) px-2 py-1.5 text-(--dlg-text) group-hover:bg-(--dlg-hover)/60"
                            >
                              {row[columnIndex] ?? ""}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {table.truncatedRows && (
                  <div className="border-t border-(--dlg-border) px-3 py-2 text-[11px] text-(--dlg-text-muted)">
                    表格较大，当前仅展示前 500 行、40 列。
                  </div>
                )}
              </div>
            ) : (
              <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words bg-(--dlg-surface) p-4 font-mono text-[12px] leading-6 text-(--dlg-text)">
                {preview.content || "（文件中没有可预览的文本内容）"}
              </pre>
            )}
          </>
        )}

        <div className="flex justify-end border-t border-(--dlg-border) px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-(--dlg-border) px-3 py-1.5 text-[12px] text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
          >
            关闭
          </button>
        </div>
    </aside>
  );
}
