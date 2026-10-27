export type DigitalLifeExpression =
  | 'annoyed_1'
  | 'annoyed_2'
  | 'annoyed_3'
  | 'asking_hug'
  | 'crying'
  | 'hugging'
  | 'idle'
  | 'petting'
  | 'study'
  | 'study_tired'

export interface DigitalLifeEmotion {
  expression: DigitalLifeExpression
  label: string
  score: number
}

interface EmotionRule {
  expression: DigitalLifeExpression
  label: string
  weight: number
  keywords: string[]
}

const RULES: EmotionRule[] = [
  {
    expression: 'asking_hug',
    label: '想要抱抱',
    weight: 3.4,
    keywords: [
      '抱抱',
      '抱一下',
      '想要抱',
      '想抱',
      '陪我',
      '陪陪我',
      '安慰',
      '别走',
      '不要走',
      '留下',
    ],
  },
  {
    expression: 'crying',
    label: '难过委屈',
    weight: 3.15,
    keywords: [
      '难过',
      '伤心',
      '委屈',
      '哭',
      '眼泪',
      '孤独',
      '寂寞',
      '失落',
      '崩溃',
      '绝望',
      '心疼',
      '被抛弃',
    ],
  },
  {
    expression: 'hugging',
    label: '安心依偎',
    weight: 3.2,
    keywords: [
      '爱你',
      '喜欢你',
      '想你',
      '亲亲',
      '贴贴',
      '温暖',
      '温柔',
      '安心',
      '好可爱',
      '乖',
      '宝贝',
    ],
  },
  {
    expression: 'petting',
    label: '开心陪伴',
    weight: 2.75,
    keywords: [
      '开心',
      '高兴',
      '笑',
      '好耶',
      '太好了',
      '成功',
      '有趣',
      '好玩',
      '嘿嘿',
      '哈哈',
      '谢谢',
      '好棒',
      '不错',
      '喜欢',
    ],
  },
  {
    expression: 'study_tired',
    label: '有点累了',
    weight: 2.9,
    keywords: [
      '好累',
      '累了',
      '困',
      '想睡',
      '睡觉',
      '疲惫',
      '熬夜',
      '没精神',
      '打哈欠',
      '休息',
      '撑不住',
    ],
  },
  {
    expression: 'study',
    label: '认真学习',
    weight: 2.5,
    keywords: [
      '学习',
      '读书',
      '看书',
      '作业',
      '考试',
      '复习',
      '题目',
      '知识',
      '工作',
      '加班',
      '代码',
      '研究',
      '思考',
    ],
  },
]

const NEGATED_MOOD =
  /(?:不要|别|不必|无需|不会|没有)(?:那么|这么|再)?(?:难过|伤心|哭|生气|担心|害怕)/g

function cleanText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(NEGATED_MOOD, ' ')
    .replace(/[*_#>`~[\]()]/g, ' ')
    .toLowerCase()
}

function scoreRule(text: string, rule: EmotionRule): number {
  let score = 0
  for (const keyword of rule.keywords) {
    let cursor = text.indexOf(keyword)
    let hits = 0
    while (cursor !== -1 && hits < 3) {
      hits += 1
      score += rule.weight
      cursor = text.indexOf(keyword, cursor + keyword.length)
    }
  }
  return score
}

function angryExpression(text: string): DigitalLifeEmotion | null {
  const mild = ['烦', '不爽', '讨厌', '可恶', '过分', '哼', '生气', '气人']
  const strong = [
    '气死',
    '滚开',
    '闭嘴',
    '混蛋',
    '发火',
    '暴怒',
    '恨你',
    '砸了',
  ]
  const mildHits = mild.filter((word) => text.includes(word)).length
  const strongHits = strong.filter((word) => text.includes(word)).length
  const score = strongHits
    ? 5 + (strongHits - 1) * 2.5 + mildHits * 0.35
    : mildHits
      ? 2.8 + (mildHits - 1) * 0.4
      : 0
  if (score === 0) return null
  const expression: DigitalLifeExpression =
    score >= 7.5 ? 'annoyed_3' : score >= 4.5 ? 'annoyed_2' : 'annoyed_1'
  const label =
    expression === 'annoyed_3'
      ? '快要气哭'
      : expression === 'annoyed_2'
        ? '真的生气了'
        : '小小抗议'
  return { expression, label, score }
}

/** 从一轮对话文本中推断最贴近现有角色素材的情绪。 */
export function inferDigitalLifeEmotion(text: string): DigitalLifeEmotion {
  const normalized = cleanText(text)
  if (!normalized.trim()) {
    return { expression: 'idle', label: '安静待机', score: 0 }
  }

  const candidates = [angryExpression(normalized)].filter(
    (item): item is DigitalLifeEmotion => item !== null,
  )
  for (const rule of RULES) {
    let score = scoreRule(normalized, rule)
    // “陪我复习”等表达同时包含陪伴词与学习词时，优先呈现正在学习的动作。
    if (rule.expression === 'study' && score > 0) score += 1.2
    if (score > 0) {
      candidates.push({ expression: rule.expression, label: rule.label, score })
    }
  }

  if (candidates.length === 0) {
    return { expression: 'idle', label: '安静待机', score: 0 }
  }
  return candidates.sort((a, b) => b.score - a.score)[0]
}

/**
 * 同时观察用户输入与 AI 回复。回复中的情绪权重略高，
 * 因为角色表情应优先跟随她本轮的反应。
 */
export function inferConversationEmotion(
  userText: string,
  assistantText: string,
): DigitalLifeEmotion {
  const assistant = inferDigitalLifeEmotion(assistantText)
  const user = inferDigitalLifeEmotion(userText)

  if (assistant.expression === 'idle') return user
  if (user.expression === 'idle') return assistant
  if (user.expression === assistant.expression) {
    return { ...assistant, score: assistant.score + user.score * 0.5 }
  }

  return assistant.score * 1.2 >= user.score ? assistant : user
}
