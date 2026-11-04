/**
 * 复制文本到剪贴板。
 *
 * Electron 的 file:// 页面和部分非安全上下文里 `navigator.clipboard` 不可用，
 * 之前只写了 `navigator.clipboard?.writeText(...)`，失败时界面仍然提示「已复制」，
 * 看起来像复制按钮没生效。这里优先用 Clipboard API，失败后退回 execCommand。
 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 继续走下面的兜底方案
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}
