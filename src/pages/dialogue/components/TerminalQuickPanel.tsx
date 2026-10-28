import { useEffect, useState } from "react";
import { Play, Square, Terminal, Trash2, X } from "lucide-react";

import { reviewTerminalCommand } from "@/services/terminal-command-review";
import { useTerminalApprovalMode } from "@/services/terminal-approval-mode";

interface TerminalQuickPanelProps {
  open: boolean;
  onClose: () => void;
}

interface TerminalToolResult {
  ok?: boolean;
  error?: string;
  data?: {
    stdout?: string;
    stderr?: string;
    exitCode?: number;
  };
}

function formatTerminalResult(result: TerminalToolResult): string {
  const stdout = String(result.data?.stdout ?? "").trimEnd();
  const stderr = String(result.data?.stderr ?? "").trimEnd();
  const exitCode = result.data?.exitCode;
  return [
    stdout,
    stderr ? `[stderr]\n${stderr}` : "",
    typeof exitCode === "number" ? `[exit ${exitCode}]` : "",
    result.error ? `[error] ${result.error}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export default function TerminalQuickPanel({
  open,
  onClose,
}: TerminalQuickPanelProps) {
  const approvalMode = useTerminalApprovalMode();
  const [command, setCommand] = useState("");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  useEffect(() => {
    setConfirmation(null);
  }, [command, approvalMode, open]);

  if (!open) return null;

  const execute = async (confirmed = false) => {
    const nextCommand = command.trim();
    if (!nextCommand || running) return;

    const review = reviewTerminalCommand(nextCommand);
    if (!confirmed && approvalMode !== "full") {
      if (approvalMode === "manual" || !review.safe) {
        setConfirmation(
          approvalMode === "manual"
            ? "手动审核模式下，每次执行都需要确认。"
            : `自动审核未通过：${review.reason}`,
        );
        return;
      }
    }

    const api = window.terminalTools;
    if (!api) {
      setOutput("[error] 终端仅在桌面客户端可用");
      return;
    }

    setConfirmation(null);
    setRunning(true);
    setOutput("");
    try {
      const result = (await api.tool("terminal_exec", {
        command: nextCommand,
      })) as TerminalToolResult;
      setOutput(formatTerminalResult(result) || "[命令执行完成，没有输出]");
    } catch (error) {
      setOutput(
        `[error] ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setRunning(false);
    }
  };

  const cancel = async () => {
    await window.terminalTools?.cancel?.();
  };

  return (
    <div className="mx-3 mt-3 overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-bg)/70">
      <div className="flex items-center justify-between border-b border-(--dlg-border-soft) px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-(--dlg-text)">
          <Terminal className="size-3.5 text-(--color-accent)" />
          本地终端
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭终端"
          title="关闭终端"
          className="inline-flex size-6 items-center justify-center rounded-md text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="space-y-2 p-3">
        <div className="flex gap-2">
          <textarea
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void execute();
              }
            }}
            rows={2}
            placeholder="输入本机命令，Enter 运行，Shift+Enter 换行"
            className="min-h-16 min-w-0 flex-1 resize-y rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-2.5 py-2 font-mono text-[12px] leading-5 text-(--dlg-text) outline-none placeholder:font-sans placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)"
          />
          <button
            type="button"
            onClick={() =>
              running ? void cancel() : void execute(Boolean(confirmation))
            }
            disabled={!running && !command.trim()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 self-end rounded-lg bg-(--color-accent) px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {running ? (
              <Square className="size-3 fill-current" />
            ) : (
              <Play className="size-3.5 fill-current" />
            )}
            {running ? "暂停" : confirmation ? "确认运行" : "运行"}
          </button>
        </div>

        {confirmation && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
            <span>{confirmation}</span>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="shrink-0 rounded px-1.5 py-0.5 hover:bg-amber-500/10"
            >
              取消
            </button>
          </div>
        )}

        {output && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOutput("")}
              aria-label="清空终端输出"
              title="清空输出"
              className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
            >
              <Trash2 className="size-3.5" />
            </button>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-(--dlg-border-soft) bg-black/25 px-2.5 py-2 pr-9 font-mono text-[11px] leading-5 text-(--dlg-text)">
              {output}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
