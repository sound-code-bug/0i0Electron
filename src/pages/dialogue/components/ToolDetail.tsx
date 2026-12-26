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

/** 工具技术名 → 中文名；技术名仍在标题右侧小字保留，方便排查。 */
const TOOL_LABELS: Record<string, string> = {
  generate_selfie: "生成自拍",
  generate_image: "生成图片",
  generate_video: "生成视频",
  set_agent_avatar: "更换头像",
  adjust_voice: "调整音色",
  speak_text: "发送语音",
  load_capability: "加载能力组",
  load_skill: "加载技能",
  list_capabilities: "查看能力目录",
  remember_memory: "记住这件事",
  web_search: "联网搜索",
  web_fetch: "读取网页",
  browse_wardrobe: "查看衣橱",
};

/** 参数键名 → 中文标签；没收录的键名原样显示。 */
const PARAM_LABELS: Record<string, string> = {
  scene: "画面",
  mood: "氛围",
  framing: "取景",
  background: "背景",
  save_outfit: "保存穿搭",
  prompt: "提示词",
  negative_prompt: "避免出现",
  size: "尺寸",
  style: "风格",
  text: "文本",
  query: "查询",
  url: "地址",
  path: "路径",
  name: "名称",
  description: "描述",
  emotion: "情绪",
  intensity: "情绪强度",
  action: "动作",
  subject: "主体",
  camera: "镜头",
  aspect_ratio: "比例",
  duration: "时长",
  model: "模型",
  key: "能力组",
  keys: "能力组",
};

/** 参数枚举值 → 中文；布尔值统一显示是/否。 */
const PARAM_VALUE_LABELS: Record<string, string> = {
  upper_body: "半身",
  full_body: "全身",
  close_up: "特写",
  portrait: "竖版",
  landscape: "横版",
  square: "方形",
};

function formatParamValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "string") return PARAM_VALUE_LABELS[value] ?? value;
  if (Array.isArray(value)) {
    return value.map((item) => formatParamValue(item)).join("、");
  }
  return asText(value);
}

/**
 * 错误信息说人话：上游原始 JSON / HTTP 状态码不直接糊到界面上，
 * 原文仍可通过复制按钮拿到，排查不受影响。
 */
function friendlyError(error: string, toolName: string): string {
  const text = error.trim();
  const isImageTool =
    toolName === "generate_selfie" || toolName === "generate_image";
  if (/502|503|504|upstream|temporarily unavailable|暂时不可用/i.test(text)) {
    return isImageTool
      ? "图片服务暂时不可用，这张没能生成出来。本次未扣积分，过一会儿再试就好。"
      : "服务暂时不可用，这一步没能完成。过一会儿再试就好。";
  }
  if (/timed out|timeout|超时/i.test(text)) {
    return isImageTool
      ? "连接图片服务超时，这张没能生成出来。本次未扣积分，可以再试一次。"
      : "连接超时，这一步没能完成。可以再试一次。";
  }
  if (/审核|moderation|inappropriate|sensitive/i.test(text)) {
    return "内容没能通过审核，这一步被拦下了。换个说法或构图再试吧。";
  }
  // 形如「图片模型请求失败：HTTP 400 {"error":{"message":"..."}}」：
  // 只留上游给的 message，状态码和 JSON 结构不展示。
  const jsonStart = text.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart)) as {
        error?: { message?: unknown } | string;
        message?: unknown;
      };
      const message =
        typeof parsed.error === "object" && typeof parsed.error?.message === "string"
          ? parsed.error.message
          : typeof parsed.error === "string"
            ? parsed.error
            : typeof parsed.message === "string"
              ? parsed.message
              : "";
      if (message.trim()) return message.trim().slice(0, 300);
    } catch {
      // 不是合法 JSON 就走下面的原文截断
    }
  }
  return text
    .replace(/^[^：:]{0,20}请求失败[：:]\s*HTTP\s*\d+\s*/i, "")
    .slice(0, 300);
}

/** 超过这个行数就先折叠，避免一条命令的输出把整个会话撑得读不下去。 */
const COLLAPSED_LINE_LIMIT = 12;

/**
 * 长文本输出块。
 *
 * 终端命令经常一次吐几十上百行（目录树、grep 结果、构建日志）。以前它直接
 * 铺成一块 56 高的小滚动区域，外层还有一个滚动容器——鼠标滚轮到底滚的是谁
 * 都说不清，整段会话的节奏也被打断。这里只保留前若干行，其余折进「展开」，
 * 想细看再点开，扫读时一眼就能略过。
 */
function OutputBlock({
  text,
  className = "",
}: {
  text: string
  className?: string
}) {
  const [expanded, setExpanded] = useState(false)
  const lines = useMemo(() => text.split("\n"), [text])
  const collapsible = lines.length > COLLAPSED_LINE_LIMIT
  const visible = collapsible && !expanded
    ? lines.slice(0, COLLAPSED_LINE_LIMIT).join("\n")
    : text
  const hiddenCount = collapsible ? lines.length - COLLAPSED_LINE_LIMIT : 0

  return (
    <div className="space-y-1">
      <pre
        className={`${PRE_CLASS} ${collapsible && !expanded ? "max-h-none overflow-hidden" : ""} ${className}`}
      >
        {visible}
      </pre>
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="text-[10.5px] text-(--dlg-text-muted) transition-colors hover:text-(--dlg-text)"
        >
          {expanded ? "收起" : `展开剩余 ${hiddenCount} 行`}
        </button>
      )}
    </div>
  )
}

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

  /*
   * 桌面工具统一返回 { ok, data: { stdout, stderr, exitCode } }，
   * 终端失败时 data 仍带着完整输出。只看顶层会把 stdout/stderr 整段丢掉，
   * 界面上就只剩一句 "Command failed: ..."，看起来像什么都没执行。
   */
  const payload =
    result?.data && typeof result.data === "object"
      ? (result.data as Record<string, unknown>)
      : result;
  const stdout =
    typeof payload?.stdout === "string" ? payload.stdout.trim() : "";
  const stderr =
    typeof payload?.stderr === "string" ? payload.stderr.trim() : "";
  const error = result && typeof result.error === "string" ? result.error : "";
  const files = Array.isArray(payload?.files) ? (payload.files as unknown[]) : [];
  const exitCode =
    typeof payload?.exitCode === "number"
      ? payload.exitCode
      : typeof payload?.exit_code === "number"
        ? payload.exit_code
        : null;
  // 旧记录里，终端命令只要非 0 退出就会存成 "Command failed: <命令>"。
  // 命令实际已经执行完，这句不是错误内容；这里按完成展示并隐藏这行噪音。
  const terminalExitOnly =
    tool.name === "terminal_exec" &&
    exitCode !== null &&
    (error === "" ||
      (error.startsWith("Command failed:") &&
        (stdout !== "" || stderr !== "")));
  const displayError = terminalExitOnly ? "" : error;
  const displayStatus = terminalExitOnly ? "done" : tool.status;
  const displayStatusText = terminalExitOnly
    ? exitCode === 0
      ? "完成"
      : `已执行（退出码 ${exitCode}）`
    : displayStatus === "error"
      ? "失败"
      : displayStatus === "running"
        ? "执行中"
        : "完成";
  const hasStructuredResult = Boolean(result) && (stdout || stderr || displayError || files.length > 0 || exitCode !== null);

  const rawArgs = tool.args && tool.args !== "{}" ? tool.args : "";
  const rawResult = tool.result ?? "";

  if (!rawArgs && !rawResult) return null;

  return (
    <div className="mt-1 ml-4 space-y-2.5 rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/60 px-3 py-2.5">
      {/* 中文名打头、状态做成小徽标，技术名退到右侧小字方便排查 */}
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-medium text-(--dlg-text)">
          {TOOL_LABELS[tool.name] ?? tool.name}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-medium ${
            displayStatus === "error"
              ? "bg-red-500/10 text-red-500"
              : displayStatus === "running"
                ? "bg-(--color-accent)/10 text-(--color-accent)"
                : terminalExitOnly && exitCode !== 0
                  ? "bg-amber-500/10 text-amber-600"
                  : "bg-emerald-500/10 text-emerald-600"
          }`}
        >
          {displayStatus === "running" ? (
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-accent)/50 motion-reduce:animate-none" />
              <span className="relative inline-flex size-1.5 rounded-full bg-(--color-accent)" />
            </span>
          ) : null}
          {displayStatusText}
        </span>
        <span className="ml-auto font-mono text-[10px] text-(--dlg-text-faint)">
          {tool.name}
        </span>
      </div>
      {command ? (
        <Section title="命令" copyValue={command}>
          <OutputBlock text={command} />
        </Section>
      ) : null}

      {code ? (
        <Section title={`脚本（${String(args?.runtime ?? tool.name)}）`} copyValue={code}>
          <OutputBlock text={code} />
        </Section>
      ) : null}

      {restArgs.length > 0 ? (
        <Section title="参数" copyValue={rawArgs}>
          <div className="space-y-1">
            {restArgs.map(([key, value]) => (
              <div
                key={key}
                className="grid grid-cols-[56px_minmax(0,1fr)] gap-2 text-[11.5px] leading-relaxed"
              >
                <span className="pt-px text-(--dlg-text-faint)">
                  {PARAM_LABELS[key] ?? key}
                </span>
                <span className="min-w-0 break-words whitespace-pre-wrap text-(--dlg-text)">
                  {formatParamValue(value)}
                </span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {displayError ? (
        <Section title="错误" tone="error" copyValue={displayError}>
          <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-2.5 py-2 text-[11.5px] leading-relaxed break-words whitespace-pre-wrap text-red-500">
            {friendlyError(displayError, tool.name)}
          </div>
        </Section>
      ) : null}

      {stdout ? (
        <Section title="输出" copyValue={stdout}>
          <OutputBlock text={stdout} />
        </Section>
      ) : null}

      {stderr ? (
        <Section title="stderr" tone="error" copyValue={stderr}>
          <OutputBlock text={stderr} className="text-amber-600" />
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
