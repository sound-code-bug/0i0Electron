import { useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/utils/clipboard";
import type { ToolRecord } from "../types";

/**
 * 工具调用详情：参数 + 结果。
 *
 * 过程条只显示一行摘要，展开后才能看到：
 * - 真正执行了什么（脚本全文 / 请求参数）
 * - 返回了什么（stdout / stderr / 错误 / 产物文件）
 */

function parseJson(raw?: string): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  return (
    <button
      type="button"
      title={copied ? "已复制" : "复制"}
      onClick={async (event) => {
        event.stopPropagation();
        const ok = await copyText(value);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        }
      }}
      className="shrink-0 rounded p-0.5 text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text)"
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  );
}

function Section({
  title,
  tone = "normal",
  children,
  copyValue,
}: {
  title: string;
  tone?: "normal" | "error";
  children: ReactNode;
  copyValue?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[10px] font-medium tracking-wide ${
            tone === "error" ? "text-red-500" : "text-(--dlg-text-muted)"
          }`}
        >
          {title}
        </span>
        {copyValue ? <CopyButton value={copyValue} /> : null}
      </div>
      {children}
    </div>
  );
}

const PRE_CLASS =
  "max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md bg-(--dlg-surface-strong) px-2 py-1.5 text-[11px] leading-relaxed text-(--dlg-text) [font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace]";

export default function ToolDetail({ tool }: { tool: ToolRecord }) {
  const args = useMemo(() => parseJson(tool.args), [tool.args]);
  const result = useMemo(() => parseJson(tool.result), [tool.result]);

  const code = args && typeof args.code === "string" ? args.code : "";
  const command = args && typeof args.command === "string" ? args.command : "";
  const restArgs = useMemo(() => {
    if (!args) return [] as Array<[string, unknown]>;
    return Object.entries(args).filter(
      ([key, value]) =>
        key !== "code" &&
        key !== "command" &&
        value !== "" &&
        value !== null &&
        value !== undefined,
    );
  }, [args]);

  const stdout = result && typeof result.stdout === "string" ? result.stdout.trim() : "";
  const stderr = result && typeof result.stderr === "string" ? result.stderr.trim() : "";
  const error = result && typeof result.error === "string" ? result.error : "";
  const files = Array.isArray(result?.files) ? (result?.files as unknown[]) : [];
  const exitCode = typeof result?.exit_code === "number" ? result?.exit_code : null;
  const hasStructuredResult = Boolean(result) && (stdout || stderr || error || files.length > 0 || exitCode !== null);

  const rawArgs = tool.args && tool.args !== "{}" ? tool.args : "";
  const rawResult = tool.result ?? "";

  if (!rawArgs && !rawResult) return null;

  return (
    <div className="mt-1 ml-4 space-y-2 rounded-lg border border-(--dlg-border) bg-(--dlg-surface)/40 px-2.5 py-2">
      {/* 工具技术名与状态：光看中文描述分不清调的是哪个工具 */}
      <div className="flex items-center gap-2 text-[10.5px] text-(--dlg-text-faint)">
        <span className="font-mono">{tool.name}</span>
        <span
          className={
            tool.status === "error"
              ? "text-red-500"
              : tool.status === "running"
                ? "text-(--color-accent)"
                : "text-emerald-600"
          }
        >
          {tool.status === "error"
            ? "失败"
            : tool.status === "running"
              ? "执行中"
              : "完成"}
        </span>
      </div>
      {command ? (
        <Section title="命令" copyValue={command}>
          <pre className={PRE_CLASS}>{command}</pre>
        </Section>
      ) : null}

      {code ? (
        <Section title={`脚本（${String(args?.runtime ?? tool.name)}）`} copyValue={code}>
          <pre className={PRE_CLASS}>{code}</pre>
        </Section>
      ) : null}

      {restArgs.length > 0 ? (
        <Section title="参数" copyValue={rawArgs}>
          <div className="space-y-0.5">
            {restArgs.map(([key, value]) => (
              <div key={key} className="flex gap-2 text-[11px] leading-relaxed">
                <span className="shrink-0 text-(--dlg-text-faint)">{key}</span>
                <span className="min-w-0 break-words text-(--dlg-text)">{asText(value)}</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {error ? (
        <Section title="错误" tone="error" copyValue={error}>
          <pre className={`${PRE_CLASS} text-red-500`}>{error}</pre>
        </Section>
      ) : null}

      {stdout ? (
        <Section title="输出" copyValue={stdout}>
          <pre className={PRE_CLASS}>{stdout}</pre>
        </Section>
      ) : null}

      {stderr ? (
        <Section title="stderr" tone="error" copyValue={stderr}>
          <pre className={`${PRE_CLASS} text-amber-600`}>{stderr}</pre>
        </Section>
      ) : null}

      {files.length > 0 ? (
        <Section title={`产物（${files.length}）`}>
          <div className="space-y-0.5">
            {files.map((file, index) => {
              const row = (typeof file === "string" ? { name: file } : file) as Record<string, unknown>;
              return (
                <div key={`${index}-${String(row.name ?? "")}`} className="break-all text-[11px] text-(--dlg-text)">
                  {String(row.path ?? row.name ?? "")}
                </div>
              );
            })}
          </div>
        </Section>
      ) : null}

      {exitCode !== null ? (
        <div className="text-[10px] text-(--dlg-text-faint)">exit code: {exitCode}</div>
      ) : null}

      {/* 兜底展示原始结果。不能再要求 !code && !command：
          那是「入参」有无，与「结果是否已结构化展示」无关。
          带 code 的工具返回纯文本时，之前会连结果一起被挡掉。 */}
      {!hasStructuredResult && rawResult ? (
        <Section title="结果" copyValue={rawResult}>
          <pre className={PRE_CLASS}>{rawResult.slice(0, 4000)}</pre>
        </Section>
      ) : null}
    </div>
  );
}
