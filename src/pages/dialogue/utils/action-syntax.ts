/**
 * 动作语法：括号里的内容当动作/指令，不是台词。
 *
 * 约定（和主流角色扮演一致）：
 *   （轻轻抱住你）        ← 动作、神态、场景
 *   （别走）              ← 用户写的就是给角色的指令或动作
 *
 * 这里只负责展示层：把括号段落标出来，让"动作"和"台词"一眼能分开。
 */

/**
 * 动作括号。
 *
 * 全角 `（）`：内容不限，出现即视为动作。
 *
 * 半角 `()`：模型实际输出里大量使用（例如「(轻轻挑眉，露出一丝狡黠的笑)」），
 * 但半角括号在正文里还有许多非动作用途，所以额外加两道限制：
 * - 括号内必须出现中日韩文字，排除 `(1)`、`(see below)`、`a(b)` 这类；
 * - 不匹配紧跟在 `]` 后面的括号，否则 Markdown 链接 `[文字](地址)` 的地址
 *   会被包进 span，链接直接失效。
 *
 * 提示词里还提到 `[]`，这里不纳入：它与 Markdown 链接、`[附件]`、
 * `[本地工具执行记录]` 等既有标记冲突，误伤面比收益大。
 */
const ACTION_RE =
  /（[^（）]{1,200}）|(?<!\])\((?=[^()\n]*[\u4e00-\u9fff\u3040-\u30ff])[^()\n]{1,200}\)/gu;

export interface ActionSegment {
  type: "action" | "text";
  content: string;
}

/** 纯文本气泡：拆成「台词 / 动作」片段，交给 React 渲染。 */
/** 正文里完全没有括号时可以跳过正则。 */
function hasActionBracket(source: string): boolean {
  return source.includes("（") || source.includes("(");
}

export function splitActionSegments(text: string): ActionSegment[] {
  const source = String(text ?? "");
  if (!source) return [];
  if (!hasActionBracket(source)) {
    return [{ type: "text", content: source }];
  }

  const segments: ActionSegment[] = [];
  let cursor = 0;
  for (const match of source.matchAll(ACTION_RE)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      segments.push({ type: "text", content: source.slice(cursor, index) });
    }
    segments.push({ type: "action", content: match[0] });
    cursor = index + match[0].length;
  }
  if (cursor < source.length) {
    segments.push({ type: "text", content: source.slice(cursor) });
  }

  return segments;
}

/**
 * Markdown 气泡：把括号动作包成 <span class="rp-action">。
 *
 * 正文走 react-markdown + rehype-raw，所以内联 span 会被正常解析；
 * 只在文本段落里替换，不碰已有的 HTML 标签（避免把属性里的括号也改掉）。
 */
export function markActionSpans(text: string): string {
  const source = String(text ?? "");
  if (!hasActionBracket(source)) return source;

  // 代码块 / 行内代码里的括号不是动作，不能塞 HTML 进去
  let inFence = false;
  return source
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;

      // 行内代码按 `...` 切开，只处理代码之外的片段
      return line
        .split(/(`[^`]*`)/g)
        .map((part, index) =>
          index % 2 === 1 ? part : part.replace(ACTION_RE, (match) => `<span class="rp-action">${match}</span>`),
        )
        .join("");
    })
    .join("\n");
}
