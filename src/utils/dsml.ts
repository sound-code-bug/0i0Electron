/**
 * DSML 文本工具调用的容错解析。
 *
 * 部分模型（DeepSeek 系）在工具通道不可用时会退化成文本协议：
 *   <||DSML||calls>
 *   <||DSML||invoke name="run_server_script">
 *   <||DSML||parameter name="code" string="true">...</||DSML||parameter>
 *   </||DSML||invoke></||DSML||calls>
 *
 * 实际流量里还有两种变体，必须一起兼容：
 *   1. 全角竖线：<｜｜DSML｜｜invoke ...>（模型 tokenizer 常见输出）
 *   2. 标记后带空格：<||DSML|| parameter ...> / </||DSML|| calls>
 *
 * 后端也会解析一遍；这里是客户端兜底：老版本后端、代理拦截或流式截断时，
 * 标记不能进气泡，调用仍然要被执行。
 */

const OPEN = '<||DSML||'
const CLOSE = '</||DSML||calls>'

/** 可能被拆包截断的标记前缀集合（ASCII + 全角 + 闭合标签）。 */
const MARKERS = [
  '<||DSML||',
  '<｜｜DSML｜｜',
  '</||DSML||calls>',
  '</｜｜DSML｜｜calls>',
]

export interface DsmlToolCall {
  tool_call_id: string
  name: string
  arguments: string
}

/** 把全角竖线、标记后的空格统一成规范写法。 */
export function normalizeDsmlMarkup(text: string): string {
  if (!text.includes('DSML')) return text

  return text
    .replace(/[｜]{2}DSML[｜]{2}/g, '||DSML||')
    .replace(/(<\/?)\|{2}DSML\|{2}(\s*)(calls|invoke|parameter)/g, '$1||DSML||$3')
}

function parseBlocks(blocks: string[]): DsmlToolCall[] {
  const calls: DsmlToolCall[] = []
  for (const block of blocks) {
    const parts = block.split(/<\|{2}DSML\|{2}invoke\s+/).slice(1)
    for (const part of parts) {
      const nameMatch = part.match(/^name="([^"]*)"/)
      if (!nameMatch) continue
      const args: Record<string, unknown> = {}
      const re =
        /<\|{2}DSML\|{2}\s*parameter\s+name="([^"]+)"([^>]*)>([\s\S]*?)<\/\|{2}DSML\|{2}\s*parameter>/g
      let match: RegExpExecArray | null
      while ((match = re.exec(part)) !== null) {
        const raw = match[3]
        if (match[2].includes('string="false"')) {
          try {
            args[match[1]] = JSON.parse(raw)
          } catch {
            args[match[1]] = raw
          }
        } else {
          args[match[1]] = raw
        }
      }
      calls.push({
        tool_call_id: `dsml_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        name: nameMatch[1],
        arguments: JSON.stringify(args),
      })
    }
  }

  return calls
}

function markerPrefixLength(buffer: string): number {
  let longest = 0
  for (const marker of MARKERS) {
    for (let size = Math.min(marker.length - 1, buffer.length); size > 0; size -= 1) {
      if (buffer.endsWith(marker.slice(0, size))) {
        longest = Math.max(longest, size)
        break
      }
    }
  }

  return longest
}

export interface DsmlStreamFilter {
  /** 输入一段流式增量，返回可以显示的正文（DSML 部分被扣住）。 */
  push(chunk: string): string
  /** 流结束时交出剩余正文。 */
  flush(): string
  /** 取出已解析出的工具调用。 */
  takeCalls(): DsmlToolCall[]
}

function markerPrefixLengthFor(buffer: string, markers: string[]): number {
  let longest = 0
  for (const marker of markers) {
    for (let size = Math.min(marker.length - 1, buffer.length); size > 0; size -= 1) {
      if (buffer.endsWith(marker.slice(0, size))) {
        longest = Math.max(longest, size)
        break
      }
    }
  }
  return longest
}

function parseLegacyToolCallBlocks(blocks: string[]): DsmlToolCall[] {
  const calls: DsmlToolCall[] = []
  for (const block of blocks) {
    const raw = block
      .replace(/^<tool_call>/i, '')
      .replace(/<\/tool_call>$/i, '')
      .trim()
    try {
      const parsed = JSON.parse(raw) as {
        name?: unknown
        arguments?: unknown
      }
      const name = String(parsed.name ?? '').trim()
      if (!name) continue
      const args =
        typeof parsed.arguments === 'string'
          ? parsed.arguments
          : JSON.stringify(parsed.arguments ?? {})
      calls.push({
        tool_call_id: `text_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        name,
        arguments: args,
      })
    } catch {
      // 非法 JSON 不执行，交给模型下一轮重新生成。
    }
  }
  return calls
}

function parseSelectCapabilityTagBlocks(blocks: string[]): DsmlToolCall[] {
  const calls: DsmlToolCall[] = []
  for (const block of blocks) {
    const body = block
      .replace(/^<selectcapability\b[^>]*>/i, '')
      .replace(/<\/selectcapability>$/i, '')
      .trim()

    const capabilityGroups: string[] = []
    const skillIds: number[] = []
    const capabilityMatch = body.match(
      /(?:capability(?:_?groups?|_keys?)?|capabilities)\s*:\s*\[([^\]]*)\]/i,
    )
    if (capabilityMatch?.[1]) {
      for (const value of capabilityMatch[1].split(/[,，]+/)) {
        const key = value.trim().replace(/^["'“”「」]+|["'“”「」]+$/g, '')
        if (key) capabilityGroups.push(key)
      }
    }
    const skillMatch = body.match(/skill_?ids?\s*:\s*\[([^\]]*)\]/i)
    if (skillMatch?.[1]) {
      for (const value of skillMatch[1].split(/[,，]+/)) {
        const id = Number(value.trim().replace(/^["'“”「」]+|["'“”「」]+$/g, ''))
        if (Number.isFinite(id) && id > 0) skillIds.push(Math.trunc(id))
      }
    }

    if (capabilityGroups.length === 0 && skillIds.length === 0) continue
    calls.push({
      tool_call_id: `text_capability_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name: 'select_capability',
      arguments: JSON.stringify({
        capability_groups: [...new Set(capabilityGroups)],
        skill_ids: [...new Set(skillIds)],
        reason: '模型以文本形式请求选择能力',
      }),
    })
  }
  return calls
}

/**
 * 兼容部分模型把能力选择写成：
 * <selectcapability>{capabilitygroups:[computer,script],skillids:[9008]}</selectcapability>
 */
/**
 * 工具轮的过程旁白过滤器：把「已完成 N 个工具…」这类回放式过程文本挡在气泡外。
 *
 * 工具轮的最终答复永远排在最后（模型先调用工具，后写正文），所以流式阶段
 * 只见到过程文本、还没见到正文时一律先扣住；一旦出现「不是过程文本」的
 * 内容，就说明正文开始了，把扣住的部分整体丢弃并放行后续。
 *
 * 这样普通对话（没有过程文本）完全不受影响：首段文字直接通过。
 */
export function createToolPreambleStreamFilter(): DsmlStreamFilter {
  let buffer = ""
  let released = false
  const flush = () => {
    buffer = ""
  }
  return {
    push(chunk: string): string {
      if (released) return chunk
      buffer += chunk
      if (!_isToolPreamble(buffer)) {
        released = true
        return buffer
      }
      // 还全是过程文本：扣住，但保留末尾几个字符判断是否已进入正文
      if (buffer.length > 4000) buffer = buffer.slice(-2000)
      return ""
    },
    flush(): string {
      if (!released) {
        buffer = ""
        return ""
      }
      return ""
    },
    takeCalls(): Array<{ tool_call_id: string; name: string; arguments: string }> {
      return []
    },
  } as DsmlStreamFilter
}

/** 文本是否仍然是「工具过程」的样子（没有正文）。 */
function _isToolPreamble(text: string): boolean {
  const trimmed = text.replace(/^\s+/, "")
  if (trimmed === "") return true
  // 工具回放的起始标记
  // 与 tool-history.ts 的 TOOL_HISTORY_PREFIX 保持一致（客户端工具回放的抬头）
  if (trimmed.startsWith("[本地工具执行记录]")) return true
  // 只出现了过程抬头，正文还没开始
  if (trimmed.startsWith("本轮答复")) return true
  // 纯工具日志式的行：以「已完成」「已调用」「正在调用」开头且没有引号台词
  const firstLine = text.split(String.fromCharCode(10))[0] ?? ""
  const looksLikeToolLog = /^(已完成|已调用|正在调用|调用工具)/.test(firstLine)
  const hasQuotedLine = text.indexOf(String.fromCharCode(8220)) >= 0
  if (looksLikeToolLog && !hasQuotedLine) {
    return true
  }
  return false
}

export function createSelectCapabilityTagStreamFilter(): DsmlStreamFilter {
  const openMarker = '<selectcapability>'
  const closeMarker = '</selectcapability>'
  const markers = [openMarker, closeMarker]
  let pending = ''
  let open = false
  const blocks: string[] = []

  return {
    push(chunk: string): string {
      pending += chunk
      let out = ''
      for (;;) {
        if (!open) {
          const index = pending.toLowerCase().indexOf(openMarker)
          if (index < 0) {
            if (
              blocks.length > 0 &&
              /^[\s。.；;，,]*$/.test(pending)
            ) {
              pending = ''
              break
            }
            const hold = markerPrefixLengthFor(pending, markers)
            out += pending.slice(0, pending.length - hold)
            pending = pending.slice(pending.length - hold)
            break
          }
          out += pending.slice(0, index)
          pending = pending.slice(index)
          open = true
          continue
        }

        const close = pending.toLowerCase().indexOf(closeMarker)
        if (close < 0) {
          if (pending.length > 32768) {
            out += pending
            pending = ''
            open = false
          }
          break
        }
        const end = close + closeMarker.length
        blocks.push(pending.slice(0, end))
        pending = pending.slice(end)
        open = false
      }
      return out
    },
    flush(): string {
      if (open) {
        pending = ''
        return ''
      }
      const rest = pending
      pending = ''
      // 模型常把标签包在两句标点之间，例如「正文。\n<selectcapability>…</selectcapability>。」。
      // 标签被吃掉后，剩下的孤立标点不应进入气泡。
      return /^[\s。.；;，,]*$/.test(rest) ? '' : rest
    },
    takeCalls(): DsmlToolCall[] {
      return parseSelectCapabilityTagBlocks(blocks.splice(0, blocks.length))
    },
  }
}

/**
 * 兼容模型直接输出：
 *   select_capability {"skill_ids":["9008"],"capability_groups":["desktop","terminal"]}
 */
function splitBareSelectCapabilityText(text: string): {
  text: string
  calls: DsmlToolCall[]
} {
  const marker = /\bselect_capability\s*\{/g
  const calls: DsmlToolCall[] = []
  let output = ''
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = marker.exec(text)) !== null) {
    const objectStart = text.indexOf('{', match.index)
    if (objectStart < 0) continue

    let depth = 0
    let inString = false
    let escaped = false
    let objectEnd = -1
    for (let index = objectStart; index < text.length; index += 1) {
      const char = text[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') {
        inString = true
      } else if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          objectEnd = index
          break
        }
      }
    }
    if (objectEnd < 0) break

    const rawArguments = text.slice(objectStart, objectEnd + 1)
    try {
      const parsed = JSON.parse(rawArguments) as Record<string, unknown>
      output += text.slice(cursor, match.index)
      calls.push({
        tool_call_id: `text_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        name: 'select_capability',
        arguments: JSON.stringify(parsed),
      })
      cursor = objectEnd + 1
      marker.lastIndex = cursor
    } catch {
      // JSON 不完整时继续扫描下一个候选。
    }
  }

  if (calls.length === 0) return { text, calls }
  output += text.slice(cursor)
  return { text: output.trim(), calls }
}

export function createLegacyToolCallStreamFilter(): DsmlStreamFilter {
  const openMarker = '<tool_call>'
  const closeMarker = '</tool_call>'
  const markers = [openMarker, closeMarker]
  let pending = ''
  let open = false
  const blocks: string[] = []

  return {
    push(chunk: string): string {
      pending += chunk
      let out = ''
      for (;;) {
        if (!open) {
          const index = pending.toLowerCase().indexOf(openMarker)
          if (index < 0) {
            const hold = markerPrefixLengthFor(pending, markers)
            out += pending.slice(0, pending.length - hold)
            pending = pending.slice(pending.length - hold)
            break
          }
          out += pending.slice(0, index)
          pending = pending.slice(index)
          open = true
          continue
        }

        const close = pending.toLowerCase().indexOf(closeMarker)
        if (close < 0) {
          if (pending.length > 32768) {
            out += pending
            pending = ''
            open = false
          }
          break
        }
        const end = close + closeMarker.length
        blocks.push(pending.slice(0, end))
        pending = pending.slice(end)
        open = false
      }
      return out
    },
    flush(): string {
      if (open) {
        pending = ''
        return ''
      }
      const rest = pending
      pending = ''
      return rest
    },
    takeCalls(): DsmlToolCall[] {
      return parseLegacyToolCallBlocks(blocks.splice(0, blocks.length))
    },
  }
}

export function createDsmlStreamFilter(): DsmlStreamFilter {
  let pending = ''
  let open = false
  const blocks: string[] = []

  return {
    push(chunk: string): string {
      pending = normalizeDsmlMarkup(pending + chunk)
      let out = ''
      for (;;) {
        if (!open) {
          const index = pending.indexOf(OPEN)
          if (index < 0) {
            const hold = markerPrefixLength(pending)
            out += pending.slice(0, pending.length - hold)
            pending = pending.slice(pending.length - hold)
            break
          }
          out += pending.slice(0, index)
          pending = pending.slice(index)
          open = true
          continue
        }

        const close = pending.indexOf(CLOSE)
        if (close < 0) {
          // 异常超长仍不闭合时按正文放行，避免整轮卡死
          if (pending.length > 32768) {
            out += pending
            pending = ''
            open = false
          }
          break
        }

        const end = close + CLOSE.length
        blocks.push(pending.slice(0, end))
        pending = pending.slice(end)
        open = false
      }

      return out
    },

    flush(): string {
      if (open || pending === '') {
        pending = ''
        return ''
      }
      const rest = pending
      pending = ''
      return rest.includes(OPEN) ? '' : rest
    },

    takeCalls(): DsmlToolCall[] {
      return parseBlocks(blocks.splice(0, blocks.length))
    },
  }
}

/** 一次性清洗整段文本（非流式响应用）。 */
export function splitDsmlText(text: string): { text: string; calls: DsmlToolCall[] } {
  const normalized = normalizeDsmlMarkup(text)
  const capabilityBlocks =
    normalized.match(/<selectcapability\b[^>]*>[\s\S]*?<\/selectcapability>/gi) ??
    []
  const capabilityCalls = parseSelectCapabilityTagBlocks(capabilityBlocks)
  const withoutCapabilityTags =
    capabilityBlocks.length > 0
      ? normalized.replace(
          /<selectcapability\b[^>]*>[\s\S]*?<\/selectcapability>/gi,
          '',
        )
      : normalized
  const capabilityClean = withoutCapabilityTags
    .replace(/<\/?selectcapability\b[^>]*>/gi, '')
    .replace(/^\s*[。.；;，,]\s*$/gm, '')
    .trim()

  if (!normalized.includes(OPEN)) {
    const legacyBlocks =
      capabilityClean.match(/<tool_call>[\s\S]*?<\/tool_call>/gi) ?? []
    const legacyText = capabilityClean
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
      .trim()
    const bare = splitBareSelectCapabilityText(legacyText)
    return {
      text: bare.text,
      calls: [
        ...capabilityCalls,
        ...parseLegacyToolCallBlocks(legacyBlocks),
        ...bare.calls,
      ],
    }
  }

  const blocks = capabilityClean.match(/<\|{2}DSML\|{2}[\s\S]*?<\/\|{2}DSML\|{2}\s*calls\s*>/g) ?? []
  const calls = parseBlocks(blocks)
  const cleaned = capabilityClean
    .replace(/<\|{2}DSML\|{2}[\s\S]*?<\/\|{2}DSML\|{2}\s*calls\s*>/g, '')
    .replace(/<\|{2}DSML\|{2}[\s\S]*$/g, '')
    .trim()

  const bare = splitBareSelectCapabilityText(cleaned)
  return {
    text: bare.text,
    calls: [...capabilityCalls, ...calls, ...bare.calls],
  }
}
