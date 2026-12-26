import { useEffect, useState, type CSSProperties } from 'react'
import { Copy, Scissors, Trash2, X } from 'lucide-react'

import {
  CATEGORY_LABELS,
  LAYER_LABEL,
  formatClock,
  MODULE_BY_KEY,
  type LoomMemory,
} from '../loom-model'
import { linkKey, type LinkKind, type LoomLink } from '../loom-links'

/** 线轴：一段记忆摊开来看，连着谁、为什么连着、这根线要不要剪 */

const KIND_LABEL: Record<LinkKind, string> = {
  word: '共用词',
  scene: '同一段对话',
  emotion: '同一种情绪',
  time: '前后脚',
  manual: '你牵的',
}

export interface SpoolRelation {
  link: LoomLink
  other: LoomMemory
}

interface SpoolProps {
  item: LoomMemory
  relations: SpoolRelation[]
  focusPair: string | null
  isLinkSource: boolean
  onSelect: (id: string) => void
  onStartLink: () => void
  onCut: (key: string) => void
  onTension: (key: string, value: number) => void
  onCopy: () => void
  onDelete: () => void
  onClose: () => void
}

export default function Spool({
  item,
  relations,
  focusPair,
  isLinkSource,
  onSelect,
  onStartLink,
  onCut,
  onTension,
  onCopy,
  onDelete,
  onClose,
}: SpoolProps) {
  const [armed, setArmed] = useState(false)

  // 换一条记忆时把「再点一次确认」收回去
  useEffect(() => {
    setArmed(false)
  }, [item.id])

  // 很久不点就自动撤回确认态，避免误删
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [armed])

  const meta = MODULE_BY_KEY[item.module]

  return (
    <aside className="spool" aria-label="这段记忆的线轴">
      <div className="spool-head">
        <span className="spool-kicker">线轴</span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="收起线轴">
          <X className="size-4" />
        </button>
      </div>

      <div className="spool-body">
        <div className="spool-meta">
          <span className="chip chip-sys" style={{ '--c': `var(--sys-${item.system})` } as CSSProperties}>
            {item.moduleLabel}
          </span>
          <span className="chip">{CATEGORY_LABELS[item.category] ?? item.category}</span>
          <span className="chip">{LAYER_LABEL[item.layer] ?? item.layer}层</span>
          <span className="chip">重要度 {item.importance}</span>
          <span className="chip chip-time">{formatClock(item.createdAt)}</span>
          {item.conversation && <span className="chip">对话 {item.conversation}</span>}
          {item.source === 'local' && <span className="chip">本地 · Obsidian</span>}
        </div>

        <p className={`spool-text${item.content.length > 220 ? ' is-long' : ''}`}>{item.content}</p>

        {meta && <p className="spool-hint">这一针落在「{meta.label}」：{meta.description}。</p>}

        <div className="rule-h">
          连着 {relations.length} 根线
          <span className="rule-num">{item.conversation ? `对话 ${item.conversation}` : ''}</span>
        </div>

        {relations.length === 0 && (
          <p className="spool-hint">
            这枚针脚还没有线。点下面的「牵一条线」，把它接到另一段记忆上。
          </p>
        )}

        {relations.map(({ link, other }) => {
          const key = linkKey(link.from, link.to)
          const editing = focusPair === key
          return (
            <div className="rel" key={key}>
              <button type="button" className="rel-main" onClick={() => onSelect(other.id)}>
                <span className="rel-kind">
                  <i className={`ln ln-${link.kind}`} aria-hidden="true" />
                  {KIND_LABEL[link.kind] ?? link.kind}
                  {link.reasons.length > 0 && (
                    <span className="rel-word">· {link.reasons.join('、')}</span>
                  )}
                </span>
                <span className="rel-text">{other.content.replace(/\s+/g, ' ').slice(0, 56)}</span>
              </button>
              <div className="rel-side">
                <span className="rel-strength">{link.score.toFixed(2)}</span>
                <button
                  type="button"
                  className="rel-cut"
                  title="剪断这根线"
                  aria-label={`剪断与「${other.content.slice(0, 12)}」的连线`}
                  onClick={() => onCut(key)}
                >
                  <Scissors className="size-3.5" />
                </button>
              </div>
              {editing && (
                <div className="rel-editor">
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="rel-word">线有多紧</span>
                      <span className="slider-val">{link.score.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(link.score * 100)}
                      aria-label="这根线的强度"
                      onChange={(event) => onTension(key, Number(event.target.value) / 100)}
                    />
                  </div>
                </div>
              )}
            </div>
          )
        })}

        <div className="spool-actions">
          <button type="button" className="btn btn-primary" onClick={onStartLink}>
            {isLinkSource ? '正在牵线…' : '牵一条线'}
          </button>
          <button type="button" className="btn btn-quiet" onClick={onCopy}>
            <Copy className="size-3.5" />
            复制原文
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (!armed) {
                setArmed(true)
                return
              }
              onDelete()
            }}
          >
            <Trash2 className="size-3.5" />
            {armed ? '再点一次确认' : '删掉这针'}
          </button>
        </div>

        <p className="spool-hint">
          {isLinkSource
            ? '现在去点另一枚针脚，线就接上了。按 Esc 收线。'
            : '点任意一根线可以调它的松紧，或者干脆剪断。'}
        </p>
      </div>
    </aside>
  )
}
