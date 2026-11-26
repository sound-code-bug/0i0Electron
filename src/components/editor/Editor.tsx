import { useEffect } from 'react'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { ListNode, ListItemNode } from '@lexical/list'
import { LinkNode } from '@lexical/link'
import {
  $getRoot,
  $getSelection,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  type EditorState,
} from 'lexical'

import './Editor.css'

interface EditorProps {
  /** 占位提示文本 */
  placeholder?: string
  /** 内容变化回调，返回纯文本 */
  onChange?: (text: string) => void
  /** 工具条内容 */
  tools?: React.ReactNode
  /** 数值变化时清空编辑器内容 */
  clearSignal?: number
  /** 数值变化时将光标聚焦到编辑器 */
  focusSignal?: number
  /** 数值变化时在光标处插入文本（用于外部注入，如 @ 成员） */
  insertSignal?: { n: number; text: string }
  /** 按下 Enter（不含 Shift）时触发 */
  onEnter?: () => void
  /** 编辑器获得焦点时触发 */
  onFocus?: () => void
  /** 编辑器失去焦点时触发 */
  onBlur?: () => void
  /** 输入区最小高度（如 160 或 '10rem'），默认 60px */
  height?: number | string
}

const theme = {
  paragraph: 'editor-paragraph',
  quote: 'editor-quote',
  heading: {
    h1: 'editor-heading-h1',
    h2: 'editor-heading-h2',
    h3: 'editor-heading-h3',
  },
  list: {
    ul: 'editor-list-ul',
    ol: 'editor-list-ol',
    listitem: 'editor-listitem',
  },
  link: 'editor-link',
  text: {
    bold: 'editor-text-bold',
    italic: 'editor-text-italic',
    underline: 'editor-text-underline',
    strikethrough: 'editor-text-strikethrough',
    code: 'editor-text-code',
  },
}

/**
 * Lexical 初始配置（模块级常量）。
 *
 * 之前每次渲染都会新建 initialConfig 对象，LexicalComposer 在父组件（对话/群聊面板）
 * 高频重渲染时会反复重建编辑器，流式输出 + 软渲染（Windows 禁用硬件加速）下开销被放大，
 * 是“卡顿/未响应”的可疑来源之一。抽成稳定引用即可避免编辑器重复初始化。
 */
const initialConfig = {
  namespace: 'StoryAIEditor',
  theme,
  nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode],
  onError: (error: Error) => {
    throw error
  },
}

/** 监听 signal 变化，清空编辑器内容 */
function ClearPlugin({ signal }: { signal: number }) {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    if (signal === 0) return
    editor.update(() => {
      $getRoot().clear()
    })
  }, [signal, editor])

  return null
}

/** 监听 signal 变化，将输入焦点与选区恢复到编辑器末尾 */
function FocusPlugin({ signal }: { signal: number }) {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    if (signal === 0) return
    editor.update(() => {
      $getRoot().selectEnd()
    })
    editor.focus()
  }, [signal, editor])

  return null
}

/** 监听 insertSignal 数值变化，在光标处插入文本（如 @ 成员） */
function InsertPlugin({ signal }: { signal: { n: number; text: string } | undefined }) {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    if (!signal || signal.n === 0) return
    editor.update(() => {
      // 无选区（编辑器未聚焦）时兜底追加到末尾
      const selection = $getSelection() ?? $getRoot().selectEnd()
      selection?.insertText(signal.text)
    })
  }, [signal, editor])

  return null
}

/** Enter 发送，Shift+Enter 换行 */
function EnterPlugin({ onEnter }: { onEnter: () => void }) {
  const [editor] = useLexicalComposerContext()

  useEffect(
    () =>
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event: KeyboardEvent | null) => {
          // 中文输入法组字中（isComposing）按回车是候选上屏操作，
          // 不应触发发送；否则拼音候选回车会误发送消息。
          if (event?.isComposing) return false
          if (event?.shiftKey) return false
          event?.preventDefault()
          onEnter()
          return true
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor, onEnter],
  )

  return null
}

export default function Editor({
  placeholder = '输入内容…',
  onChange,
  tools,
  clearSignal = 0,
  focusSignal = 0,
  insertSignal,
  onEnter,
  onFocus,
  onBlur,
  height,
}: EditorProps) {
  const handleChange = (editorState: EditorState) => {
    editorState.read(() => {
      onChange?.($getRoot().getTextContent())
    })
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="editor-container bg-[--color-bg-sidebar]!">
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className="editor-input"
              style={height !== undefined ? { minHeight: height } : undefined}
              aria-placeholder={placeholder}
              placeholder={<div className="editor-placeholder">{placeholder}</div>}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <HistoryPlugin />
        <ListPlugin />
        {onChange && <OnChangePlugin onChange={handleChange} />}
        <ClearPlugin signal={clearSignal} />
        <FocusPlugin signal={focusSignal} />
        <InsertPlugin signal={insertSignal} />
        {onEnter && <EnterPlugin onEnter={onEnter} />}
        {tools}
      </div>
    </LexicalComposer>
  )
}
