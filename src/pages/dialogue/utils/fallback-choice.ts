export interface FallbackChoiceOption {
  id: string
  label: string
  description?: string
}

export interface FallbackChoice {
  title: string
  options: FallbackChoiceOption[]
}

const STRONG_CHOICE_INTENT =
  /(方案|选项|请选择|供你选择|让你选|哪一个|其一|或输入|自定义)/
const LABELED_OPTION_RE =
  /^([A-Za-z]|[0-9]{1,2}|[①-⑳])\s*[.、:：)）]\s*(.+)$/
const BULLET_RE = /^[-*•]\s+(.+)$/

function stripMarkdown(line: string): string {
  return line
    .replace(/^\s*(?:[-*•>]\s*)+/, '')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .trim()
}

function splitLabelDescription(text: string): {
  label: string
  description?: string
} {
  const cleaned = text.replace(/\*\*/g, '').trim()
  const matched = cleaned.match(/^(.+?)\s*[（(](.+?)[）)]\s*$/)
  if (!matched) return { label: cleaned }
  return {
    label: matched[1].trim(),
    description: matched[2].trim(),
  }
}

/**
 * 兜底识别模型直接写在正文里的选项。
 *
 * 正常情况下模型应该调用 ask_user_choice；但不同模型的工具调用稳定性不一致，
 * 这里专门识别截图里这种「A: ... / B: ...」或「- 方案一 / - 方案二」文本，
 * 让用户仍然可以点击继续，而不是只能手动复制文字。
 */
export function extractFallbackChoices(text: string): FallbackChoice | null {
  if (!text || text.length > 30000) return null

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return null

  const labeled: FallbackChoiceOption[] = []
  const bullets: FallbackChoiceOption[] = []
  let title = ''

  for (const line of lines) {
    const bulletMatch = line.match(BULLET_RE)
    const cleaned = stripMarkdown(line)
    const labeledMatch = cleaned.match(LABELED_OPTION_RE)

    if (labeledMatch) {
      const { label, description } = splitLabelDescription(labeledMatch[2])
      if (label && label.length <= 100) {
        const id = labeledMatch[1]
        labeled.push({
          id,
          label,
          ...(description ? { description } : {}),
        })
        continue
      }
    }

    if (bulletMatch) {
      const { label, description } = splitLabelDescription(bulletMatch[1])
      if (label && label.length <= 100 && !/^(请|你|我|现在|以上|如果|然后)/.test(label)) {
        bullets.push({
          id: `option-${bullets.length + 1}`,
          label,
          ...(description ? { description } : {}),
        })
        continue
      }
    }

    if (
      !title &&
      STRONG_CHOICE_INTENT.test(cleaned) &&
      cleaned.length <= 140
    ) {
      title = cleaned.replace(/[：:]\s*$/, '')
    }
  }

  // 意图判据只看「标题行」和「结尾提问」，不再扫描全文：
  // 「方案 / 选项 / 自定义」都是高频词，正文任意位置命中就把普通步骤说明
  // 渲染成「需要你决定」的卡片，用户一点还会把步骤当成选项发出去。
  // 字母编号（A/B）本身就是强信号，由下面的 letterPair 单独放行。
  const trimmedText = text.trim()
  const asksToChoose = /[?？]\s*$/.test(trimmedText.slice(-40))
  const strongIntent = Boolean(title) || asksToChoose
  const letterPair =
    labeled.length >= 2 &&
    labeled.every((option) => /^[A-Za-z]$/.test(option.id))

  if (labeled.length >= 2 && (strongIntent || letterPair)) {
    return {
      title: title || '请选择一个方案',
      options: labeled.slice(0, 8),
    }
  }
  if (strongIntent && bullets.length >= 2) {
    return {
      title: title || '请选择一个方案',
      options: bullets.slice(0, 8),
    }
  }
  return null
}
