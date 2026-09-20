import { useEffect, useRef, useState } from 'react'

interface PromptInputProps {
  /** 受控值（如模板/选项选择后外部写入），变化时回写输入框；未传时内部自管理 */
  value?: string
  /** 占位提示文本 */
  placeholder?: string
  /** 内容变化回调，返回纯文本 */
  onChange?: (text: string) => void
  /** 底部工具条内容 */
  tools?: React.ReactNode
  /** 按下 Enter（不含 Shift、不含输入法组词）时触发 */
  onEnter?: () => void
  /** 输入区最小高度（如 160 或 '10rem'），默认 60px */
  height?: number | string
  /** 外部写入文本（如 AI 优化结果），变化时替换输入框内容 */
  externalText?: string
  /** 外部文本写入完成回调（用于重置信号） */
  onExternalTextConsumed?: () => void
}

/** 文生图提示词输入框：轻量 textarea，支持外部文本回填与 Enter 生成 */
export default function PromptInput({
  value: controlledValue,
  placeholder = '输入内容…',
  onChange,
  tools,
  onEnter,
  height,
  externalText,
  onExternalTextConsumed,
}: PromptInputProps) {
  const [value, setValue] = useState('')
  const composingRef = useRef(false)
  const consumedRef = useRef<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  /** 外部受控同步：父级 value 变化（非用户输入）时回写内部状态 */
  useEffect(() => {
    if (controlledValue !== undefined) {
      setValue((prev) => (prev === controlledValue ? prev : controlledValue))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledValue])

  /** 外部文本（如 AI 优化结果）回填并聚焦 */
  useEffect(() => {
    if (!externalText || externalText === consumedRef.current) return
    consumedRef.current = externalText
    setValue(externalText)
    onChange?.(externalText)
    onExternalTextConsumed?.()
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }
    })
  }, [externalText, onChange, onExternalTextConsumed])

  /** Enter 生成，Shift+Enter 换行，输入法组词期间不触发 */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || composingRef.current) return
    e.preventDefault()
    onEnter?.()
  }

  return (
    <div className="relative overflow-hidden rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary)">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          onChange?.(e.target.value)
        }}
        onCompositionStart={() => {
          composingRef.current = true
        }}
        onCompositionEnd={() => {
          composingRef.current = false
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        style={height !== undefined ? { minHeight: height } : undefined}
        className="w-full resize-none px-3.5 py-3 text-[13px] leading-relaxed text-(--color-text-primary) outline-none placeholder:text-(--color-text-secondary)"
      />
      {tools}
    </div>
  )
}
