import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  BookOpen,
  Bot,
  Clock3,
  Heart,
  Loader2,
  MessageCircle,
  MonitorCog,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Thermometer,
  Utensils,
  Volume2,
  X,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useNavigate } from 'react-router-dom'
import { toViews } from '@/components/chat-panel/history'
import { useChatStream } from '@/pages/dialogue/hooks/useChatStream'
import type { ChatOptions, MessageView } from '@/pages/dialogue/types'
import {
  getHomeAssistant,
} from '@/services/api/client-characters'
import {
  getConversationMessages,
  startConversation,
} from '@/services/api/client-chat'
import { useAuthStore } from '@/stores/authStore'
import { cn } from '@/lib/utils'
import {
  inferConversationEmotion,
  inferDigitalLifeEmotion,
  type DigitalLifeEmotion,
} from './emotion'
import './digital-life.css'

const CONVERSATION_KEY = 'digital-life:conversation-uuid'
const SETTINGS_KEY = 'digital-life:react-settings'
const DIGITAL_LIFE_AGENT_NAME = '图鲸鲸'
const HISTORY_TIMEOUT_MS = 9_000
const REPLY_CHATTER_LINGER_MS = 8_000
const ASSET_ROOT = `${import.meta.env.BASE_URL}digital-life/assets`
// 与首页对话默认行为一致：流式、分段、自动技能匹配，默认关闭思考模式。
const CHAT_OPTIONS: ChatOptions = {
  streamMode: true,
  segmentedMode: true,
  autoScroll: true,
  skillAutoMatch: true,
  thinkingMode: 'disabled',
}

const IDLE_EMOTION: DigitalLifeEmotion = {
  expression: 'idle',
  label: '安静待机',
  score: 0,
}

type VisualExpression =
  | 'annoyed_1'
  | 'annoyed_2'
  | 'annoyed_3'
  | 'asking_hug'
  | 'blink'
  | 'crying'
  | 'feeding_base'
  | 'feeding_chew'
  | 'feeding_ready'
  | 'hugging'
  | 'idle'
  | 'petting'
  | 'study'
  | 'study_tired'

type ChatterContext = VisualExpression | 'comfort'

/**
 * 一次性身体动作：不依赖新立绘，靠 CSS 变换叠在呼吸动画上。
 * 想加新动作时：这里加一个名字，CSS 里加对应的 @keyframes，再在交互处 playMotion。
 */
type MotionKind = 'nod' | 'shake' | 'hop' | 'sway' | 'tilt'

interface ChatterState {
  visible: boolean
  context: ChatterContext
  text: string
  kind: 'ambient' | 'reply'
  streaming: boolean
  sourceId?: string
}

interface SceneSettings {
  showNodeInfo: boolean
  showEmotionPanel: boolean
  showRootEnvironment: boolean
  showConsole: boolean
  showClock: boolean
  showRecognitionPanel: boolean
  showBehaviorPanel: boolean
  showParticles: boolean
  showChatter: boolean
  autoBlink: boolean
  mouseTracking: boolean
  enablePet: boolean
  enablePinch: boolean
  characterScale: number
  brightness: number
  motion: number
  pinchTolerance: number
  hugDuration: number
  studyMinutes: number
  nodeRefresh: number
  fps: number
}

interface ConsoleLine {
  id: number
  time: string
  text: string
}

const DEFAULT_SETTINGS: SceneSettings = {
  showNodeInfo: true,
  showEmotionPanel: true,
  showRootEnvironment: true,
  showConsole: true,
  showClock: true,
  showRecognitionPanel: true,
  showBehaviorPanel: true,
  showParticles: true,
  showChatter: true,
  autoBlink: true,
  mouseTracking: true,
  enablePet: true,
  enablePinch: true,
  characterScale: 100,
  brightness: 88,
  motion: 80,
  pinchTolerance: 4,
  hugDuration: 4.2,
  studyMinutes: 10,
  nodeRefresh: 5,
  fps: 30,
}

const EXPRESSION_LABEL: Record<VisualExpression, string> = {
  annoyed_1: '小小抗议',
  annoyed_2: '真的生气了',
  annoyed_3: '快要气哭',
  asking_hug: '想要抱抱',
  blink: '轻轻眨眼',
  crying: '难过委屈',
  feeding_base: '等你喂饭',
  feeding_chew: '慢慢嚼嚼',
  feeding_ready: '准备开饭',
  hugging: '安心依偎',
  idle: '安静待机',
  petting: '开心陪伴',
  study: '认真学习',
  study_tired: '有点累了',
}

const EXPRESSION_CODE: Record<VisualExpression, string> = {
  annoyed_1: 'ANNOYED I',
  annoyed_2: 'ANNOYED II',
  annoyed_3: 'ANNOYED III',
  asking_hug: 'HUG REQUEST',
  blink: 'BLINK',
  crying: 'CRYING',
  feeding_base: 'MEAL / WAIT',
  feeding_chew: 'MEAL / CHEW',
  feeding_ready: 'MEAL / READY',
  hugging: 'HUGGING',
  idle: 'IDLE',
  petting: 'PETTING',
  study: 'STUDY',
  study_tired: 'TIRED',
}

const EXPRESSION_DESCRIPTION: Record<VisualExpression, string> = {
  annoyed_1: '呆毛轻轻翘起，正在表达一点小意见。',
  annoyed_2: '她认真地看着你，这次真的有点生气。',
  annoyed_3: '再多一下就要委屈了，先哄哄她吧。',
  asking_hug: '她张开手，等你靠近一点。',
  blink: '视线短暂离开，呼吸仍然平稳。',
  crying: '情绪信号偏高，需要一个温柔的安抚。',
  feeding_base: '双手托着饭碗，等你把这一口送来。',
  feeding_chew: '慢慢嚼嚼，进食状态平稳。',
  feeding_ready: '勺子已经举好，正在准备开饭。',
  hugging: '被稳稳抱住，情绪正在慢慢回落。',
  idle: '呆毛还醒着，本人正在发呆。',
  petting: '头顶传来温度，心情正在变好。',
  study: '陪她一起看书，计时正在进行。',
  study_tired: '这一轮看完了，她抬头等你摸摸头。',
}

const CHATTER_LABEL: Record<ChatterContext, string> = {
  annoyed_1: '发会儿呆',
  annoyed_2: '认真抗议',
  annoyed_3: '快要气哭',
  asking_hug: '求抱抱',
  blink: '轻轻眨眼',
  comfort: '被安慰啦',
  crying: '有点委屈',
  feeding_base: '等饭饭',
  feeding_chew: '慢慢嚼嚼',
  feeding_ready: '准备开饭',
  hugging: '安心依偎',
  idle: '发会儿呆',
  petting: '摸摸头',
  study: '认真学习',
  study_tired: '等你摸头',
}

const CHATTER_LINES: Partial<Record<ChatterContext, string[]>> = {
  idle: [
    '探头——(｡･ω･｡)ﾉ',
    '没什么事，就是看看你。',
    '你忙，我在旁边待机。',
    '今天的发呆名额，还剩一点。',
    '鼠标又从那一边跑过去了。',
  ],
  petting: [
    '唔……手心暖暖的。',
    '往这边一点点……对。',
    '摸摸电量：正在充电。',
    '头发乱一点也没关系。',
  ],
  comfort: [
    '呜……慢慢摸就好。',
    '好啦……不瘪嘴了。',
    '手心借我靠一下。',
  ],
  annoyed_1: ['哼，小鲸鱼也会生气的。', '被你捏扁一点点啦。'],
  annoyed_2: ['怎么又捏嘛……', '眉毛都皱起来了哦。'],
  annoyed_3: ['再捏、就真的要哭了哦……', '先摸摸头好不好。'],
  crying: [
    '呜……脸颊都捏酸了。',
    '先不捏了，好不好。',
    '鼻子酸酸的，哼。',
  ],
  asking_hug: [
    '手已经伸出来了……',
    '可以抱抱我吗？',
    '这次不是要捏脸哦。',
  ],
  hugging: ['接住啦——', '好暖，脑袋空空的。', '刚刚的委屈，散掉一点啦。'],
  study: ['再看一页……就一页！', '这句话看了三遍。', '先不要告诉我答案。'],
  study_tired: [
    '这行字开始晃来晃去了……',
    '能摸摸头，帮忙降个温吗？',
    '书签先夹好，抬头看看你。',
  ],
  feeding_base: ['饭碗抱稳了。', '这一口要接住哦。'],
  feeding_ready: ['饭香先跑过来了。', '啊呜——接住这一勺。'],
  feeding_chew: ['唔……香香的。', '嘴巴正在忙碌中。'],
  blink: ['只是轻轻眨一下眼。'],
}

const INITIAL_CHATTER: ChatterState = {
  visible: true,
  context: 'idle',
  text: '探头——(｡･ω･｡)ﾉ',
  kind: 'ambient',
  streaming: false,
}

const CHARACTER_IMAGE: Record<VisualExpression, string> = {
  annoyed_1: `${ASSET_ROOT}/character/annoyed_1.png`,
  annoyed_2: `${ASSET_ROOT}/character/annoyed_2.png`,
  annoyed_3: `${ASSET_ROOT}/character/annoyed_3.png`,
  asking_hug: `${ASSET_ROOT}/character/asking_hug.png`,
  blink: `${ASSET_ROOT}/character/blink.png`,
  crying: `${ASSET_ROOT}/character/crying.png`,
  feeding_base: `${ASSET_ROOT}/character/feeding_base.png`,
  feeding_chew: `${ASSET_ROOT}/character/feeding_chew.png`,
  feeding_ready: `${ASSET_ROOT}/character/feeding_ready.png`,
  hugging: `${ASSET_ROOT}/character/hugging.png`,
  idle: `${ASSET_ROOT}/character/idle.png`,
  petting: `${ASSET_ROOT}/character/petting.png`,
  study: `${ASSET_ROOT}/character/study.png`,
  study_tired: `${ASSET_ROOT}/character/study_tired.png`,
}

const CHARACTER_EXPRESSIONS = Object.keys(
  CHARACTER_IMAGE,
) as VisualExpression[]

const PARTICLES = Array.from({ length: 18 }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  top: `${(index * 53 + 9) % 100}%`,
  delay: `${(index % 7) * -1.1}s`,
  duration: `${7 + (index % 5) * 1.5}s`,
  size: `${1 + (index % 3)}px`,
}))

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return `${pad(hours)}:${pad(minutes)}:${pad(rest)}`
}

function formatStudyTime(seconds: number): string {
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

function loadSettings(): SceneSettings {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY)
    if (!stored) return DEFAULT_SETTINGS
    return {
      ...DEFAULT_SETTINGS,
      ...(JSON.parse(stored) as Partial<SceneSettings>),
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

function MarkdownMessage({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => (
          <p className="mb-2 whitespace-pre-wrap break-words last:mb-0">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="mb-2 ml-4 list-disc space-y-1">{children}</ul>
        ),
        ol: ({ children }) => (
          <ol className="mb-2 ml-4 list-decimal space-y-1">{children}</ol>
        ),
        blockquote: ({ children }) => (
          <blockquote className="my-2 border-l-2 border-emerald-300/40 pl-3 italic text-white/65">
            {children}
          </blockquote>
        ),
        code: ({ children, className }) => (
          <code
            className={cn(
              'rounded bg-black/30 px-1 py-0.5 text-[12px]',
              className,
            )}
          >
            {children}
          </code>
        ),
        a: ({ children, href }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-300 underline"
          >
            {children}
          </a>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  )
}

function ChatMessage({ message }: { message: MessageView }) {
  const isUser = message.role === 'user'
  if (message.role === 'narration') {
    return (
      <div className="px-3 py-1 text-center text-[11px] leading-5 text-white/45">
        <MarkdownMessage content={message.content} />
      </div>
    )
  }

  return (
    <div
      className={cn('flex gap-2.5', isUser ? 'justify-end' : 'justify-start')}
    >
      {!isUser && (
        <span className="mt-0.5 grid size-7 flex-none place-items-center rounded-md border border-emerald-300/20 bg-emerald-300/10 text-emerald-300">
          <Bot className="size-3.5" />
        </span>
      )}
      <div
        className={cn(
          'max-w-[86%] rounded-lg border px-3 py-2 text-[12px] leading-5',
          isUser
            ? 'border-emerald-300/25 bg-emerald-400/15 text-white'
            : 'border-white/10 bg-black/24 text-white/88',
        )}
      >
        {!isUser && message.speakerName && (
          <p className="mb-1 text-[10px] font-medium text-emerald-300/80">
            {message.speakerName}
          </p>
        )}
        {message.content ? (
          <MarkdownMessage content={message.content} />
        ) : message.streaming ? (
          <span className="flex items-center gap-1.5 text-white/45">
            <Loader2 className="size-3 animate-spin" />
            正在回应
          </span>
        ) : (
          <span className="text-white/40">暂无内容</span>
        )}
        {message.streaming && message.content && (
          <span className="ml-1 inline-block h-3 w-1 animate-pulse rounded-sm bg-emerald-300 align-middle" />
        )}
      </div>
    </div>
  )
}

function ChatHistory({
  messages,
  loading,
  listRef,
}: {
  messages: MessageView[]
  loading: boolean
  listRef: RefObject<HTMLDivElement | null>
}) {
  return (
    <div ref={listRef} className="dl-inline-chat-history">
      {loading ? (
        <div role="status" className="dl-inline-chat-loading">
          <Loader2 />
          <span>正在读取对话</span>
        </div>
      ) : messages.length === 0 ? (
        null
      ) : (
        messages.map((item) => <ChatMessage key={item.id} message={item} />)
      )}
    </div>
  )
}

function ChatComposer({
  input,
  isReplying,
  isPreparing,
  isLoggedIn,
  onInputChange,
  onKeyDown,
  onSend,
  onStop,
  onLogin,
}: {
  input: string
  isReplying: boolean
  isPreparing: boolean
  isLoggedIn: boolean
  onInputChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onSend: () => void
  onStop: () => void
  onLogin: () => void
}) {
  return (
    <footer className="dl-inline-chat-composer">
      {!isLoggedIn ? (
        <button
          type="button"
          onClick={onLogin}
          className="dl-inline-chat-login"
        >
          <MessageCircle />
          登录后开始对话
        </button>
      ) : (
        <div className="dl-inline-composer-box">
          <textarea
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="对图鲸鲸说点什么…"
            rows={1}
            maxLength={4000}
          />
          {isReplying ? (
            <button
              type="button"
              onClick={onStop}
              title="停止生成"
              className="dl-inline-send is-stop"
            >
              <Square />
            </button>
          ) : isPreparing ? (
            <button
              type="button"
              disabled
              title="正在准备对话"
              className="dl-inline-send is-preparing"
            >
              <Loader2 />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!input.trim()}
              title="发送"
              className="dl-inline-send"
            >
              <Send />
            </button>
          )}
        </div>
      )}
    </footer>
  )
}

function DigitalLifeChatPanel({
  messages,
  historyLoading,
  isReplying,
  isPreparing,
  error,
  input,
  isLoggedIn,
  listRef,
  onInputChange,
  onKeyDown,
  onSend,
  onStop,
  onLogin,
  onRetry,
  onReset,
}: {
  messages: MessageView[]
  historyLoading: boolean
  isReplying: boolean
  isPreparing: boolean
  error: string
  input: string
  isLoggedIn: boolean
  listRef: RefObject<HTMLDivElement | null>
  onInputChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onSend: () => void
  onStop: () => void
  onLogin: () => void
  onRetry: () => void
  onReset: () => void
}) {
  return (
    <section aria-label="与图鲸鲸对话" className="dl-inline-chat">
      <header className="dl-inline-chat-heading">
        <span
          className={cn(
            'dl-inline-chat-dot',
            (isReplying || isPreparing) && 'is-replying',
          )}
        />
        <strong>图鲸鲸</strong>
        <small>
          {isPreparing
            ? '正在建立连接'
            : isReplying
              ? '正在组织回应'
              : '在线陪伴'}
        </small>
        <button
          type="button"
          onClick={onReset}
          disabled={isPreparing}
          title="开始新对话"
        >
          <Plus />
        </button>
      </header>
      <ChatHistory
        messages={messages}
        loading={historyLoading}
        listRef={listRef}
      />
      {error && (
        <div className="dl-inline-chat-error">
          <span>{error}</span>
          <button type="button" onClick={onRetry}>
            重试
          </button>
        </div>
      )}
      <ChatComposer
        input={input}
        isReplying={isReplying}
        isPreparing={isPreparing}
        isLoggedIn={isLoggedIn}
        onInputChange={onInputChange}
        onKeyDown={onKeyDown}
        onSend={onSend}
        onStop={onStop}
        onLogin={onLogin}
      />
    </section>
  )
}

function ToggleRow({
  label,
  checked,
  onChange,
  note,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  note?: string
}) {
  return (
    <>
      <label className="dl-setting-row">
        <span>{label}</span>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <i aria-hidden="true" />
      </label>
      {note && <p className="dl-setting-note">{note}</p>}
    </>
  )
}

function RangeRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="dl-range-row">
      <span>
        {label}
        <output>
          {value}
          {unit}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

function DigitalLifeSettings({
  settings,
  onChange,
  onClose,
  onReset,
}: {
  settings: SceneSettings
  onChange: <K extends keyof SceneSettings>(
    key: K,
    value: SceneSettings[K],
  ) => void
  onClose: () => void
  onReset: () => void
}) {
  const update =
    <K extends keyof SceneSettings>(key: K) =>
      (value: SceneSettings[K]) =>
        onChange(key, value)

  return (
    <div className="dl-settings-overlay" role="presentation" onMouseDown={onClose}>
      <aside
        className="dl-settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dl-settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dl-settings-heading">
          <div>
            <span>SIMULATION PARAMETERS</span>
            <h2 id="dl-settings-title">数字生命设置</h2>
          </div>
          <button type="button" onClick={onClose} title="关闭设置">
            <X className="size-5" />
          </button>
        </header>
        <p className="dl-settings-intro">
          REACT SCENE / 所有显示与互动均由当前页面接管
        </p>

        <div className="dl-settings-scroll">
          <fieldset>
            <legend>界面组件</legend>
            <ToggleRow
              label="550W 节点信息"
              checked={settings.showNodeInfo}
              onChange={update('showNodeInfo')}
            />
            <ToggleRow
              label="情绪识别面板"
              checked={settings.showEmotionPanel}
              onChange={update('showEmotionPanel')}
            />
            <ToggleRow
              label="根服务器环境"
              checked={settings.showRootEnvironment}
              onChange={update('showRootEnvironment')}
            />
            <ToggleRow
              label="运行控制台"
              checked={settings.showConsole}
              onChange={update('showConsole')}
            />
            <ToggleRow
              label="识别与追踪"
              checked={settings.showRecognitionPanel}
              onChange={update('showRecognitionPanel')}
            />
            <ToggleRow
              label="行为控制"
              checked={settings.showBehaviorPanel}
              onChange={update('showBehaviorPanel')}
            />
            <ToggleRow
              label="系统时钟"
              checked={settings.showClock}
              onChange={update('showClock')}
            />
          </fieldset>

          <fieldset>
            <legend>角色与互动</legend>
            <ToggleRow
              label="身体与眼神跟随"
              checked={settings.mouseTracking}
              onChange={update('mouseTracking')}
            />
            <ToggleRow
              label="摸摸头"
              checked={settings.enablePet}
              onChange={update('enablePet')}
            />
            <ToggleRow
              label="点击捏脸"
              checked={settings.enablePinch}
              onChange={update('enablePinch')}
            />
            <ToggleRow
              label="自动眨眼"
              checked={settings.autoBlink}
              onChange={update('autoBlink')}
            />
            <RangeRow
              label="角色大小"
              value={settings.characterScale}
              min={75}
              max={120}
              unit="%"
              onChange={update('characterScale')}
            />
            <RangeRow
              label="动作幅度"
              value={settings.motion}
              min={0}
              max={100}
              unit="%"
              onChange={update('motion')}
            />
            <RangeRow
              label="捏脸容忍次数"
              value={settings.pinchTolerance}
              min={2}
              max={6}
              unit=" 次"
              onChange={update('pinchTolerance')}
            />
            <RangeRow
              label="抱抱持续时间"
              value={settings.hugDuration}
              min={2}
              max={10}
              step={0.5}
              unit=" 秒"
              onChange={update('hugDuration')}
            />
          </fieldset>

          <fieldset>
            <legend>环境与节奏</legend>
            <RangeRow
              label="环境亮度"
              value={settings.brightness}
              min={45}
              max={115}
              unit="%"
              onChange={update('brightness')}
            />
            <RangeRow
              label="每轮学习时长"
              value={settings.studyMinutes}
              min={1}
              max={120}
              unit=" 分钟"
              onChange={update('studyMinutes')}
            />
            <RangeRow
              label="节点读数刷新"
              value={settings.nodeRefresh}
              min={2}
              max={60}
              unit=" 秒"
              onChange={update('nodeRefresh')}
            />
            <ToggleRow
              label="漂浮微尘"
              checked={settings.showParticles}
              onChange={update('showParticles')}
            />
            <ToggleRow
              label="偶尔小声碎碎念"
              checked={settings.showChatter}
              onChange={update('showChatter')}
            />
            <RangeRow
              label="动画帧率参考"
              value={settings.fps}
              min={15}
              max={60}
              unit=" FPS"
              onChange={update('fps')}
            />
          </fieldset>
        </div>

        <footer className="dl-settings-footer">
          <button type="button" onClick={onReset}>
            <RotateCcw className="size-3.5" />
            恢复默认
          </button>
          <span>自动保存在本机</span>
        </footer>
      </aside>
    </div>
  )
}

function BrandBar({
  sessionSeconds,
  memory,
  mood,
  alertActive,
  onOpenSettings,
}: {
  sessionSeconds: number
  memory: number
  mood: number
  alertActive: boolean
  onOpenSettings: () => void
}) {
  return (
    <header className="dl-brandbar">
      <div className="dl-brand">
        <span className="dl-brand-mark">
          <Sparkles className="size-5" />
        </span>
        <div>
          <strong>DEEPSEEK</strong>
          <span>DIGITAL LIFE / 图鲸鲸</span>
        </div>
      </div>
      <div className="dl-top-datum dl-top-memory">
        <div className="dl-datum-line">
          <span>550W MEMORY POOL</span>
          <b>{memory.toFixed(1)}%</b>
        </div>
        <div className="dl-datum-line">
          <span>MOOD</span>
          <i className="dl-mood-track" title={`心情 ${mood} / 100`}>
            <b style={{ width: `${mood}%` }} />
          </i>
        </div>
      </div>
      <div className="dl-top-datum dl-top-status">
        <span>
          SYSTEM LINK
          <i className="dl-barcode dl-barcode-short" aria-hidden="true" />
        </span>
        <b>LOCAL / ACTIVE</b>
      </div>
      <div className="dl-top-datum dl-top-alert">
        <span>ALERTS</span>
        <b
          className={cn('dl-alert-mark', alertActive && 'is-alert')}
          aria-label={alertActive ? '需要关注' : '状态正常'}
        >
          {alertActive ? '!' : '·'}
        </b>
      </div>
      <div className="dl-top-datum dl-top-session">
        <span>SESSION ELAPSED</span>
        <div className="dl-datum-line">
          <b>{formatElapsed(sessionSeconds)}</b>
          <i className="dl-barcode" aria-hidden="true" />
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenSettings}
        title="打开数字生命设置"
        className="dl-settings-trigger"
      >
        <Settings2 />
      </button>
    </header>
  )
}

function Meter({ value }: { value: number }) {
  return (
    <span className="dl-meter" aria-hidden="true">
      <i style={{ width: `${clamp(value, 0, 100)}%` }} />
    </span>
  )
}

function DigitalLifeSidePanel({
  settings,
  expression,
  resources,
}: {
  settings: SceneSettings
  expression: VisualExpression
  resources: { cpu: number; memory: number; temperature: number; coolant: number }
}) {
  return (
    <aside className="dl-side-panel dl-hud">
      {settings.showNodeInfo && (
        <section className="dl-hud-section dl-system-core">
          <h2>
            <MonitorCog />
            SYSTEM CORE / 550W
          </h2>
          <div className="dl-stat-line">
            <span>COMPUTE LOAD</span>
            <b>{resources.cpu.toFixed(1)}%</b>
          </div>
          <Meter value={resources.cpu} />
          <div className="dl-stat-line">
            <span>MEMORY POOL</span>
            <b>{resources.memory.toFixed(1)}%</b>
          </div>
          <Meter value={resources.memory} />
          <p className="dl-micro">
            {(resources.memory * 1.28).toFixed(1)} / 128.0 TB · Q-MEM
          </p>
          <dl className="dl-mini-grid">
            <div>
              <dt>CPU</dt>
              <dd>i1000-550W</dd>
            </div>
            <div>
              <dt>GPU</dt>
              <dd>RTX 50900 Ti</dd>
            </div>
            <div>
              <dt>OS</dt>
              <dd>MOSS OS 5.50</dd>
            </div>
            <div>
              <dt>UPTIME</dt>
              <dd>550 D 00 H 10 M</dd>
            </div>
          </dl>
        </section>
      )}

      {settings.showEmotionPanel && (
        <section className="dl-hud-section dl-emotion-block">
          <h2>EMOTION MAP</h2>
          <div className="dl-emotion-line">
            <strong>{EXPRESSION_LABEL[expression]}</strong>
            <span>{EXPRESSION_CODE[expression]}</span>
          </div>
          <p>{EXPRESSION_DESCRIPTION[expression]}</p>
          <i className="dl-wave" aria-hidden="true" />
        </section>
      )}

      {settings.showRootEnvironment && (
        <section className="dl-hud-section dl-root-block">
          <h2>
            <Thermometer />
            IPV6 ROOT / BEIJING
          </h2>
          <dl className="dl-mini-grid">
            <div>
              <dt>NODE</dt>
              <dd>CN-BJ / ROOT-01</dd>
            </div>
            <div>
              <dt>CORE TEMP.</dt>
              <dd>{resources.temperature.toFixed(1)}°C</dd>
            </div>
            <div>
              <dt>COOLANT</dt>
              <dd>{resources.coolant.toFixed(1)}°C</dd>
            </div>
            <div>
              <dt>SYNC STATUS</dt>
              <dd>SYNCHRONIZED</dd>
            </div>
          </dl>
          <div className="dl-root-location">
            <span>中国互联网中心</span>
            <strong>北京基地 · 旧址</strong>
          </div>
          <div className="dl-root-credit">
            <span>IMMERSION COOLING</span>
            <span>LINK STABLE</span>
          </div>
        </section>
      )}
    </aside>
  )
}

function BehaviorPanel({
  isStudying,
  studyElapsed,
  studyTotal,
  isFeeding,
  feedProgress,
  feedStatus,
  showHug,
  onStudy,
  onFeed,
  onHug,
  onOpenSettings,
}: {
  isStudying: boolean
  studyElapsed: number
  studyTotal: number
  isFeeding: boolean
  feedProgress: number
  feedStatus: string
  showHug: boolean
  onStudy: () => void
  onFeed: () => void
  onHug: () => void
  onOpenSettings: () => void
}) {
  return (
    <section className="dl-behavior">
      <h2>BEHAVIOR PARAMETERS</h2>
      <button
        type="button"
        className={cn('dl-action-button', isStudying && 'is-active')}
        disabled={isStudying || isFeeding}
        onClick={onStudy}
      >
        <BookOpen />
        <span>{isStudying ? '正在陪她看书' : '让她学习'}</span>
        <small>STUDY</small>
      </button>
      {isStudying && (
        <div className="dl-study-progress">
          <span>
            {formatStudyTime(studyElapsed)} / {formatStudyTime(studyTotal)}
          </span>
          <Meter
            value={studyTotal ? (studyElapsed / studyTotal) * 100 : 0}
          />
        </div>
      )}
      <button
        type="button"
        className={cn('dl-action-button', isFeeding && 'is-active')}
        disabled={isStudying || isFeeding}
        onClick={onFeed}
      >
        <Utensils />
        <span>{isFeeding ? '正在慢慢吃饭' : '喂她大白饭'}</span>
        <small>RICE</small>
      </button>
      {isFeeding && (
        <div className="dl-feed-progress" aria-live="polite">
          <span>{feedStatus}</span>
          <Meter value={feedProgress} />
        </div>
      )}
      {showHug && (
        <button type="button" className="dl-hug-button" onClick={onHug}>
          <Heart className="size-4 fill-current" />
          抱抱她
        </button>
      )}
      <button type="button" className="dl-text-button" onClick={onOpenSettings}>
        系统配置
        <span>SYSTEM CONFIG. +</span>
      </button>
    </section>
  )
}

function RuntimeConsole({
  children,
  logs,
  settings,
  expression,
  isStudying,
  studyElapsed,
  studyTotal,
  isFeeding,
  feedProgress,
  feedStatus,
  showHug,
  onStudy,
  onFeed,
  onHug,
  onOpenSettings,
}: {
  children?: ReactNode
  logs: ConsoleLine[]
  settings: SceneSettings
  expression: VisualExpression
  isStudying: boolean
  studyElapsed: number
  studyTotal: number
  isFeeding: boolean
  feedProgress: number
  feedStatus: string
  showHug: boolean
  onStudy: () => void
  onFeed: () => void
  onHug: () => void
  onOpenSettings: () => void
}) {
  return (
    <aside className="dl-console-panel dl-hud">
      {settings.showConsole && (
        <section className="dl-console">
          <div className="dl-console-title">
            <i />
            <span>DEEPSEEK / RUNTIME</span>
            <b />
          </div>
          <pre>
            {logs.map((line) => `${line.time}  ${line.text}`).join('\n')}
            {'\n'}▌
          </pre>
          <div className="dl-console-foot">
            <span>LOCAL EVENT STREAM</span>
            <span>CONNECTED</span>
          </div>
        </section>
      )}
      {settings.showRecognitionPanel && (
        <section className="dl-recognition">
          <h2>RECOGNITION</h2>
          <dl>
            <div>
              <dt>SUBJECT</dt>
              <dd>DEEPSEEK</dd>
            </div>
            <div>
              <dt>SCENE</dt>
              <dd>INTERIOR</dd>
            </div>
            <div>
              <dt>TRACKING</dt>
              <dd>ACTIVE</dd>
            </div>
            <div>
              <dt>STATE</dt>
              <dd>{EXPRESSION_CODE[expression]}</dd>
            </div>
          </dl>
        </section>
      )}
      {settings.showBehaviorPanel && (
        <BehaviorPanel
          isStudying={isStudying}
          studyElapsed={studyElapsed}
          studyTotal={studyTotal}
          isFeeding={isFeeding}
          feedProgress={feedProgress}
          feedStatus={feedStatus}
          showHug={showHug}
          onStudy={onStudy}
          onFeed={onFeed}
          onHug={onHug}
          onOpenSettings={onOpenSettings}
        />
      )}
      {children}
    </aside>
  )
}

function ChatterBubble({
  chatter,
  onClose,
  onReply,
}: {
  chatter: ChatterState
  onClose: () => void
  /** 点击随口说的那句话，把它送回输入框继续聊 */
  onReply?: (text: string) => void
}) {
  const bubbleRef = useRef<HTMLElement>(null)
  const replyRef = useRef<HTMLDivElement>(null)
  const [tail, setTail] = useState({
    width: 360,
    height: 38,
    anchor: 39,
    tipX: 78,
    tipY: 38,
  })

  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    if (!bubble || !chatter.visible) return

    const updateTail = () => {
      const bubbleRect = bubble.getBoundingClientRect()
      const stageRect = document
        .querySelector<HTMLElement>('.dl-character-stage')
        ?.getBoundingClientRect()
      const width = Math.max(1, bubbleRect.width)
      const faceX = stageRect
        ? stageRect.left + stageRect.width * 0.52
        : bubbleRect.left + width * 0.3
      const faceY = stageRect
        ? stageRect.top + stageRect.height * 0.46
        : bubbleRect.bottom + 32
      const anchor = clamp(faceX - bubbleRect.left, 28, width - 28)
      const height = stageRect
        ? clamp(stageRect.width * 0.04, 22, 38)
        : 38
      const dx = faceX - bubbleRect.left - anchor
      const down = Math.max(10, faceY - bubbleRect.bottom)
      const length = Math.hypot(dx, down)

      setTail({
        width,
        height,
        anchor,
        tipX: anchor + (dx / length) * height,
        tipY: (down / length) * height,
      })
    }

    updateTail()
    const observer = new ResizeObserver(updateTail)
    observer.observe(bubble)
    const stage = document.querySelector<HTMLElement>('.dl-character-stage')
    if (stage) observer.observe(stage)
    window.addEventListener('resize', updateTail)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateTail)
    }
  }, [chatter.text, chatter.visible])

  useEffect(() => {
    const reply = replyRef.current
    if (!reply || chatter.kind !== 'reply') return
    reply.scrollTop = chatter.streaming ? reply.scrollHeight : 0
  }, [chatter.kind, chatter.streaming, chatter.text])

  if (!chatter.visible) return null

  const tailLeft = tail.anchor - 12
  const tailRight = tail.anchor + 12
  const tailPath = [
    `M ${tailLeft} 0`,
    `Q ${tail.anchor - 8} 8 ${tail.tipX} ${tail.tipY}`,
    `Q ${tail.anchor + 9} 10 ${tailRight} 0`,
    'Z',
  ].join(' ')

  return (
    <aside
      ref={bubbleRef}
      className={cn(
        'dl-chatter-bubble',
        chatter.kind === 'reply' && 'is-reply',
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      <svg
        className="dl-chatter-tail"
        viewBox={`0 0 ${tail.width} ${tail.height}`}
        style={{ height: tail.height }}
        aria-hidden="true"
      >
        <path d={tailPath} />
      </svg>
      <div className='dl-chatter-heading-box'>
        <div className="dl-chatter-heading">
          <Heart aria-hidden="true" />
          <small>{chatter.kind === 'reply' ? '图鲸鲸' : '小声说'}</small>
          <span>
            {chatter.kind === 'reply'
              ? chatter.streaming
                ? '正在回应'
                : '刚刚回应'
              : CHATTER_LABEL[chatter.context]}
          </span>
        </div>
        <button
          type="button"
          className="dl-chatter-close"
          aria-label="关闭这轮聊天气泡"
          onClick={onClose}
        >
          <X />
        </button>
        {chatter.kind === 'reply' ? (
          <div ref={replyRef} className="dl-chatter-reply">
            {chatter.text ? (
              <MarkdownMessage content={chatter.text} />
            ) : (
              <p>正在想怎么回答你……</p>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="dl-chatter-reply-button"
            title="接着这句话聊下去"
            onClick={() => {
              onReply?.(chatter.text)
              onClose()
            }}
          >
            {chatter.text}
          </button>
        )}
      </div>
    </aside>
  )
}

function ClockFooter({
  now,
  sessionSeconds,
}: {
  now: Date
  sessionSeconds: number
}) {
  const daySeconds =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
  const dayPercent = (daySeconds / 86_400) * 100
  const clockParts = formatClock(now).split(':')

  return (
    <footer className="dl-clock-footer dl-hud">
      <div className="dl-clock-row">
        <div className="dl-run-indicator" title="模拟器正在运行">
          <span>RUN</span>
          <i />
        </div>
        <div className="dl-calendar">
          <span>SYSTEM TIME / 系统时间</span>
          <strong>
            {now.getFullYear()} / {pad(now.getMonth() + 1)} /{' '}
            {pad(now.getDate())}
          </strong>
        </div>
        <time className="dl-clock" dateTime={now.toISOString()}>
          {clockParts[0]}
          <span>:</span>
          {clockParts[1]}
          <span>:</span>
          {clockParts[2]}
        </time>
        <div className="dl-day-info">
          <span>SESSION</span>
          <b>{formatElapsed(sessionSeconds)}</b>
        </div>
        <div className="dl-day-info">
          <span>DAY ELAPSED</span>
          <b>{dayPercent.toFixed(2)}%</b>
        </div>
      </div>
      <div className="dl-day-track" aria-hidden="true">
        <div style={{ width: `${dayPercent}%` }} />
        <i style={{ left: `${dayPercent}%` }} />
      </div>
      <div className="dl-track-labels">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
    </footer>
  )
}

function QuickActions({
  isStudying,
  isFeeding,
  showHug,
  onStudy,
  onFeed,
  onHug,
  onOpenSettings,
}: {
  isStudying: boolean
  isFeeding: boolean
  showHug: boolean
  onStudy: () => void
  onFeed: () => void
  onHug: () => void
  onOpenSettings: () => void
}) {
  return (
    <nav className="dl-quick-actions" aria-label="数字生命快捷操作">
      {/* <button
        type="button"
        title="陪她看书"
        disabled={isStudying || isFeeding}
        onClick={onStudy}
      >
        <BookOpen />
      </button> */}
      {/* <button
        type="button"
        title="喂她大白饭"
        disabled={isStudying || isFeeding}
        onClick={onFeed}
      >
        <Utensils />
      </button> */}
      {/* {showHug && (
        <button type="button" title="抱抱她" onClick={onHug}>
          <Heart className="fill-current" />
        </button>
      )}
      <button type="button" title="打开设置" onClick={onOpenSettings}>
        <Settings2 />
      </button> */}
    </nav>
  )
}

function CharacterCanvas({
  expression,
  label,
}: {
  expression: VisualExpression
  label: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imagesRef = useRef<
    Partial<Record<VisualExpression, HTMLImageElement>>
  >({})
  const snapshotRef = useRef<HTMLCanvasElement | null>(null)
  const currentExpressionRef = useRef<VisualExpression | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const [ready, setReady] = useState(false)

  const drawFrame = useCallback((progress: number) => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    context.clearRect(0, 0, canvas.width, canvas.height)
    const current = currentExpressionRef.current
    const currentImage = current ? imagesRef.current[current] : null
    const snapshot = snapshotRef.current

    if (snapshot && progress < 1) {
      context.globalAlpha = 1
      context.drawImage(snapshot, 0, 0, canvas.width, canvas.height)
    }
    if (currentImage) {
      context.globalAlpha = progress < 1 ? progress : 1
      context.drawImage(currentImage, 0, 0, canvas.width, canvas.height)
    }
    context.globalAlpha = 1
  }, [])

  useEffect(() => {
    let cancelled = false
    const loaded: Partial<Record<VisualExpression, HTMLImageElement>> = {}

    const load = (expressionName: VisualExpression) =>
      new Promise<void>((resolve) => {
        const image = new Image()
        image.decoding = 'async'
        image.onload = () => {
          loaded[expressionName] = image
          void image
            .decode()
            .catch(() => undefined)
            .finally(() => resolve())
        }
        image.onerror = () => resolve()
        image.src = CHARACTER_IMAGE[expressionName]
      })

    void Promise.all(CHARACTER_EXPRESSIONS.map(load)).then(() => {
      if (cancelled) return
      imagesRef.current = loaded
      currentExpressionRef.current = loaded.idle
        ? 'idle'
        : (CHARACTER_EXPRESSIONS[0] ?? null)
      snapshotRef.current = null
      drawFrame(1)
      setReady(true)
    })

    return () => {
      cancelled = true
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
    }
  }, [drawFrame])

  useEffect(() => {
    if (!ready || currentExpressionRef.current === expression) return
    if (!imagesRef.current[expression]) return

    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current)
    }

    const canvas = canvasRef.current
    if (!canvas) return
    const snapshot = document.createElement('canvas')
    snapshot.width = canvas.width
    snapshot.height = canvas.height
    snapshot.getContext('2d')?.drawImage(canvas, 0, 0)
    snapshotRef.current = snapshot
    currentExpressionRef.current = expression
    const startedAt = performance.now()

    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 210)
      drawFrame(progress)
      if (progress < 1) {
        animationFrameRef.current = window.requestAnimationFrame(animate)
      } else {
        snapshotRef.current = null
        animationFrameRef.current = null
      }
    }

    animationFrameRef.current = window.requestAnimationFrame(animate)
  }, [drawFrame, expression, ready])

  useEffect(
    () => () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current)
      }
    },
    [],
  )

  return (
    <>
      <img
        className={cn(
          'dl-character-fallback',
          ready && 'is-hidden',
        )}
        src={CHARACTER_IMAGE.idle}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <canvas
        ref={canvasRef}
        className={cn('dl-character-canvas', ready && 'is-ready')}
        width={1254}
        height={1254}
        role="img"
        aria-label={`图鲸鲸，${label}`}
      />
    </>
  )
}

export default function DigitalLifePage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const messageListRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<HTMLDivElement>(null)
  const temporaryTimerRef = useRef<number | null>(null)
  const feedTimersRef = useRef<number[]>([])
  const digitalLifeAgentIdRef = useRef<number | null>(null)
  const digitalLifeAgentRequestRef = useRef<Promise<number> | null>(null)
  const conversationStartRef = useRef<Promise<string> | null>(null)
  const sessionStartedRef = useRef(Date.now())
  const logIdRef = useRef(1)
  const pinchClearTimerRef = useRef<number | null>(null)
  const chatterHideTimerRef = useRef<number | null>(null)
  const chatterCursorRef = useRef(0)
  const dismissedReplyIdRef = useRef('')
  const now = useNow()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState<SceneSettings>(loadSettings)
  const [chatter, setChatter] = useState<ChatterState>(() => ({
    ...INITIAL_CHATTER,
    visible: settings.showChatter,
  }))
  const [input, setInput] = useState('')
  const [emotion, setEmotion] = useState<DigitalLifeEmotion>(IDLE_EMOTION)
  const [manualExpression, setManualExpression] =
    useState<VisualExpression | null>(null)
  const [blinking, setBlinking] = useState(false)
  const [pinchCount, setPinchCount] = useState(0)
  /** 一次性动作：key 变化时重启动画，同一动作连点也会重新播 */
  const [motion, setMotion] = useState<{ kind: MotionKind; key: number } | null>(null)
  const playMotion = useCallback((kind: MotionKind) => {
    setMotion({ kind, key: Date.now() })
  }, [])
  /** 心情值 0-100：摸头/喂饭/学习上升，捏脸下降 */
  const [mood, setMood] = useState(62)
  const [needsHug, setNeedsHug] = useState(false)
  const [isStudying, setIsStudying] = useState(false)
  const [studyElapsed, setStudyElapsed] = useState(0)
  const [isFeeding, setIsFeeding] = useState(false)
  const [feedProgress, setFeedProgress] = useState(0)
  const [feedStatus, setFeedStatus] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [isStartingChat, setIsStartingChat] = useState(false)
  const [digitalLifeAgentId, setDigitalLifeAgentId] = useState<number>()
  const [startError, setStartError] = useState('')
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const [resources, setResources] = useState({
    cpu: 24.8,
    memory: 38.6,
    temperature: 31.8,
    coolant: 18.6,
  })
  const [logs, setLogs] = useState<ConsoleLine[]>(() => [
    {
      id: 0,
      time: formatClock(new Date()),
      text: 'BOOT  react.digital-life scene ready',
    },
    {
      id: 1,
      time: formatClock(new Date()),
      text: 'LINK  local avatar renderer connected',
    },
  ])
  const [initialConversationUuid] = useState(
    () => localStorage.getItem(CONVERSATION_KEY) ?? '',
  )

  const pushLog = useCallback((text: string) => {
    const line: ConsoleLine = {
      id: logIdRef.current++,
      time: formatClock(new Date()),
      text,
    }
    setLogs((current) => [...current.slice(-5), line])
  }, [])

  const loadDigitalLifeAgentId = useCallback(() => {
    if (digitalLifeAgentIdRef.current) {
      return Promise.resolve(digitalLifeAgentIdRef.current)
    }
    if (digitalLifeAgentRequestRef.current) {
      return digitalLifeAgentRequestRef.current
    }

    const request = (async () => {
      const response = await getHomeAssistant()
      const agentId = Number(response.data?.id)
      if (response.status !== 200 || !agentId) {
        throw new Error(response.info || '首页助手尚未配置')
      }

      digitalLifeAgentIdRef.current = agentId
      setDigitalLifeAgentId(agentId)
      return agentId
    })().finally(() => {
      digitalLifeAgentRequestRef.current = null
    })

    digitalLifeAgentRequestRef.current = request
    return request
  }, [])

  const setTemporaryExpression = useCallback(
    (expression: VisualExpression, duration = 1_200) => {
      if (temporaryTimerRef.current !== null) {
        window.clearTimeout(temporaryTimerRef.current)
      }
      setManualExpression(expression)
      temporaryTimerRef.current = window.setTimeout(() => {
        setManualExpression(null)
        temporaryTimerRef.current = null
      }, duration)
    },
    [],
  )

  const onSendComplete = useCallback(
    (userText: string, aiResponse: string) => {
      setEmotion(inferConversationEmotion(userText, aiResponse))
    },
    [],
  )

  const chat = useChatStream({
    options: CHAT_OPTIONS,
    conversationUuid: initialConversationUuid,
    onSendComplete,
    agentId: digitalLifeAgentId,
    agentName: '图鲸鲸',
  })

  const {
    messages,
    setHistoryMessages,
    isReplying,
    error,
    setError,
    send,
    stop,
    retry,
    conversationIdRef,
  } = chat

  const studyTotal = settings.studyMinutes * 60
  const displayExpression: VisualExpression =
    manualExpression ?? (emotion.expression as VisualExpression)
  const effectiveExpression: VisualExpression =
    blinking ? 'blink' : displayExpression
  const showHug =
    needsHug ||
    emotion.expression === 'asking_hug' ||
    emotion.expression === 'crying'

  const pageStyle = {
    '--dl-brightness': settings.brightness / 100,
    '--dl-character-scale': settings.characterScale / 100,
    '--dl-motion': settings.motion / 100,
  } as CSSProperties

  const updateSetting = useCallback(
    <K extends keyof SceneSettings>(key: K, value: SceneSettings[K]) => {
      setSettings((current) => ({ ...current, [key]: value }))
    },
    [],
  )

  const showChatter = useCallback(
    (context: ChatterContext) => {
      if (!settings.showChatter || settingsOpen) return
      if (chatter.visible && chatter.kind === 'reply') return
      const lines = CHATTER_LINES[context] ?? CHATTER_LINES.idle ?? []
      if (lines.length === 0) return
      const text = lines[chatterCursorRef.current % lines.length]
      chatterCursorRef.current += 1
      setChatter({
        visible: true,
        context,
        text,
        kind: 'ambient',
        streaming: false,
      })
      if (chatterHideTimerRef.current !== null) {
        window.clearTimeout(chatterHideTimerRef.current)
      }
      chatterHideTimerRef.current = window.setTimeout(() => {
        setChatter((current) => ({ ...current, visible: false }))
        chatterHideTimerRef.current = null
      }, 9_000)
    },
    [chatter.kind, chatter.visible, settings.showChatter, settingsOpen],
  )

  const closeChatter = useCallback(() => {
    if (chatterHideTimerRef.current !== null) {
      window.clearTimeout(chatterHideTimerRef.current)
      chatterHideTimerRef.current = null
    }
    setChatter((current) => {
      if (current.kind === 'reply' && current.sourceId) {
        dismissedReplyIdRef.current = current.sourceId
      }
      return { ...current, visible: false }
    })
  }, [])

  const latestAssistantMessage = messages.findLast(
    (message) => message.role === 'assistant',
  )
  const latestAssistantText = latestAssistantMessage?.content.trim() ?? ''

  useEffect(() => {
    const message = latestAssistantMessage
    if (!message || !settings.showChatter || settingsOpen) return
    if (dismissedReplyIdRef.current === message.id) return
    if (!message.streaming && !latestAssistantText) return

    const replyStreaming = Boolean(message.streaming) || isReplying
    if (replyStreaming && chatterHideTimerRef.current !== null) {
      window.clearTimeout(chatterHideTimerRef.current)
      chatterHideTimerRef.current = null
    }

    setChatter({
      visible: true,
      context: effectiveExpression,
      text: latestAssistantText,
      kind: 'reply',
      streaming: Boolean(message.streaming),
      sourceId: message.id,
    })

    if (replyStreaming || chatterHideTimerRef.current !== null) return

    chatterHideTimerRef.current = window.setTimeout(() => {
      setChatter((current) => {
        if (current.kind !== 'reply' || current.sourceId !== message.id) {
          return current
        }
        dismissedReplyIdRef.current = message.id
        return { ...current, visible: false }
      })
      chatterHideTimerRef.current = null
    }, REPLY_CHATTER_LINGER_MS)
  }, [
    effectiveExpression,
    isReplying,
    latestAssistantMessage?.id,
    latestAssistantMessage?.streaming,
    latestAssistantText,
    settings.showChatter,
    settingsOpen,
  ])

  const openSettings = useCallback(() => {
    setSettingsOpen(true)
    pushLog('UI    settings panel opened')
  }, [pushLog])

  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
    pushLog('UI    settings saved locally')
  }, [pushLog])

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS)
    pushLog('CFG   defaults restored')
  }, [pushLog])

  const petCharacter = useCallback(() => {
    if (!settings.enablePet) return
    const wasCrying = manualExpression === 'crying'
    if (temporaryTimerRef.current !== null) {
      window.clearTimeout(temporaryTimerRef.current)
    }
    setTemporaryExpression('petting', 1_250)
    setPinchCount(0)
    playMotion('sway')
    setMood((value) => clamp(value + 6, 0, 100))
    showChatter(wasCrying ? 'comfort' : 'petting')
    pushLog('PET   head touched / mood softened')
    if (
      emotion.expression === 'crying' ||
      emotion.expression === 'asking_hug' ||
      manualExpression === 'crying'
    ) {
      setEmotion(IDLE_EMOTION)
    }
    if (wasCrying) {
      window.setTimeout(() => {
        setNeedsHug(true)
        pushLog('HUG   invitation ready after petting')
      }, 1_300)
    }
  }, [
    emotion.expression,
    manualExpression,
    pushLog,
    setTemporaryExpression,
    settings.enablePet,
    showChatter,
  ])

  const pinchCharacter = useCallback(() => {
    if (!settings.enablePinch || isFeeding) return
    if (manualExpression === 'crying') return
    const next = pinchCount + 1
    if (next >= settings.pinchTolerance) {
      if (temporaryTimerRef.current !== null) {
        window.clearTimeout(temporaryTimerRef.current)
      }
      setManualExpression('crying')
      setPinchCount(0)
      setNeedsHug(false)
      showChatter('crying')
      pushLog('MOOD  pinch limit reached / crying')
      return
    }

    setPinchCount(next)
    playMotion('shake')
    setMood((value) => clamp(value - 8, 0, 100))
    const expression: VisualExpression =
      next >= 3 ? 'annoyed_3' : next === 2 ? 'annoyed_2' : 'annoyed_1'
    setTemporaryExpression(expression, 1_300)
    showChatter(expression)
    if (pinchClearTimerRef.current !== null) {
      window.clearTimeout(pinchClearTimerRef.current)
    }
    pinchClearTimerRef.current = window.setTimeout(
      () => setPinchCount(0),
      12_000,
    )
    pushLog(`MOOD  cheek pinch ${next}/${settings.pinchTolerance}`)
  }, [
    isFeeding,
    manualExpression,
    pinchCount,
    pushLog,
    setTemporaryExpression,
    settings.enablePinch,
    settings.pinchTolerance,
    showChatter,
  ])

  const hugCharacter = useCallback(() => {
    if (temporaryTimerRef.current !== null) {
      window.clearTimeout(temporaryTimerRef.current)
    }
    setManualExpression('hugging')
    setNeedsHug(false)
    setPinchCount(0)
    playMotion('hop')
    setMood((value) => clamp(value + 10, 0, 100))
    showChatter('hugging')
    if (
      emotion.expression === 'asking_hug' ||
      emotion.expression === 'crying'
    ) {
      setEmotion(IDLE_EMOTION)
    }
    pushLog('HUG   embrace started')
    temporaryTimerRef.current = window.setTimeout(
      () => {
        setManualExpression(null)
        temporaryTimerRef.current = null
        pushLog('HUG   embrace complete / mood stable')
      },
      settings.hugDuration * 1_000,
    )
  }, [
    emotion.expression,
    pushLog,
    settings.hugDuration,
    showChatter,
  ])

  const startStudy = useCallback(() => {
    if (isFeeding) return
    setStudyElapsed(0)
    setIsStudying(true)
    setNeedsHug(false)
    setManualExpression('study')
    playMotion('tilt')
    setMood((value) => clamp(value + 3, 0, 100))
    showChatter('study')
    pushLog(`STUDY round started / ${settings.studyMinutes} min`)
  }, [isFeeding, pushLog, settings.studyMinutes, showChatter])

  const startFeeding = useCallback(() => {
    if (isStudying || isFeeding) return
    feedTimersRef.current.forEach((timer) => window.clearTimeout(timer))
    feedTimersRef.current = []
    setIsFeeding(true)
    setFeedProgress(8)
    setFeedStatus('她把饭碗抱稳了')
    setManualExpression('feeding_base')
    playMotion('nod')
    setMood((value) => clamp(value + 4, 0, 100))
    showChatter('feeding_base')
    pushLog('MEAL  rice bowl accepted')

    const steps: Array<{
      delay: number
      progress: number
      expression: VisualExpression
      status: string
      log: string
    }> = [
        {
          delay: 900,
          progress: 28,
          expression: 'feeding_ready',
          status: '勺子送过来了，她认真看着',
          log: 'MEAL  spoon ready',
        },
        {
          delay: 2_100,
          progress: 58,
          expression: 'feeding_base',
          status: '第一口吃到了',
          log: 'MEAL  first bite',
        },
        {
          delay: 3_500,
          progress: 84,
          expression: 'feeding_chew',
          status: '正在慢慢嚼嚼',
          log: 'MEAL  chewing',
        },
        {
          delay: 5_100,
          progress: 100,
          expression: 'petting',
          status: '吃好了，心情不错',
          log: 'MEAL  bowl empty',
        },
      ]

    steps.forEach((step, index) => {
      const timer = window.setTimeout(() => {
        setFeedProgress(step.progress)
        setFeedStatus(step.status)
        setManualExpression(step.expression)
        showChatter(
          step.expression.startsWith('feeding_')
            ? step.expression
            : 'feeding_chew',
        )
        pushLog(step.log)
        if (index === steps.length - 1) {
          setIsFeeding(false)
          setFeedStatus('')
          window.setTimeout(() => {
            setManualExpression((current) =>
              current === 'petting' ? null : current,
            )
          }, 1_200)
        }
      }, step.delay)
      feedTimersRef.current.push(timer)
    })
  }, [isFeeding, isStudying, pushLog, showChatter])

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    if (!initialConversationUuid || !user) return
    let cancelled = false
    let timedOut = false
    let agentMismatch = false
    let timeoutTimer = 0
    setHistoryLoading(true)

    const loadHistory = async () => {
      const expectedAgentId = await loadDigitalLifeAgentId()
      const response = await getConversationMessages(initialConversationUuid, {
        limit: 40,
      })
      if (Number(response.data.agent_id) !== expectedAgentId) {
        agentMismatch = true
        throw new Error('conversation-agent-mismatch')
      }
      return response
    }

    const timeout = new Promise<never>((_, reject) => {
      timeoutTimer = window.setTimeout(() => {
        timedOut = true
        reject(new Error('history-timeout'))
      }, HISTORY_TIMEOUT_MS)
    })

    void Promise.race([loadHistory(), timeout])
      .then((response) => {
        if (cancelled) return
        const views = toViews(response.data.messages ?? [])
        setHistoryMessages(views)
        const assistantIndex = views.findLastIndex(
          (message) => message.role === 'assistant',
        )
        if (assistantIndex >= 0) {
          const assistant = views[assistantIndex]
          const previousUser = views
            .slice(0, assistantIndex)
            .findLast((message) => message.role === 'user')
          setEmotion(
            inferConversationEmotion(
              previousUser?.content ?? '',
              assistant.content,
            ),
          )
        }
      })
      .catch(() => {
        if (cancelled) return
        localStorage.removeItem(CONVERSATION_KEY)
        conversationIdRef.current = ''
        setHistoryMessages([])
        pushLog(
          timedOut
            ? 'WARN  history timeout / local scene continues'
            : agentMismatch
              ? 'WARN  history role mismatch / session reset'
            : 'WARN  history unavailable / session reset',
        )
      })
      .finally(() => {
        window.clearTimeout(timeoutTimer)
        if (!cancelled) setHistoryLoading(false)
      })

    return () => {
      cancelled = true
      window.clearTimeout(timeoutTimer)
    }
  }, [
    conversationIdRef,
    initialConversationUuid,
    loadDigitalLifeAgentId,
    pushLog,
    setHistoryMessages,
    user,
  ])

  useEffect(() => {
    if (!user) return
    const activeId = conversationIdRef.current
    if (activeId) localStorage.setItem(CONVERSATION_KEY, activeId)
  }, [conversationIdRef, isReplying, messages, user])

  useEffect(() => {
    const lastAssistant = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant')
    if (
      !lastAssistant?.streaming ||
      lastAssistant.content.trim().length < 6
    ) {
      return
    }
    const timer = window.setTimeout(() => {
      setEmotion(inferDigitalLifeEmotion(lastAssistant.content))
    }, 450)
    return () => window.clearTimeout(timer)
  }, [messages])

  useEffect(() => {
    const list = messageListRef.current
    if (!list) return
    list.scrollTop = list.scrollHeight
  }, [messages])

  useEffect(() => {
    if (!isReplying) return
    const fallback = window.setTimeout(() => {
      stop()
      pushLog('WARN  reply fallback timeout / stream stopped')
    }, 90_000)
    return () => window.clearTimeout(fallback)
  }, [isReplying, pushLog, stop])

  useEffect(() => {
    if (!settings.autoBlink || manualExpression || settingsOpen) {
      setBlinking(false)
      return
    }
    let blinkOffTimer = 0
    let nextBlinkTimer = 0
    const schedule = () => {
      nextBlinkTimer = window.setTimeout(
        () => {
          setBlinking(true)
          blinkOffTimer = window.setTimeout(() => {
            setBlinking(false)
            schedule()
          }, 140)
        },
        3_600 + Math.round(Math.random() * 2_400),
      )
    }
    schedule()
    return () => {
      window.clearTimeout(nextBlinkTimer)
      window.clearTimeout(blinkOffTimer)
    }
  }, [manualExpression, settings.autoBlink, settingsOpen])

  useEffect(() => {
    if (!settings.showChatter || settingsOpen) {
      closeChatter()
      return
    }
    const timer = window.setInterval(() => {
      if (isFeeding) {
        showChatter('feeding_base')
      } else if (isStudying) {
        showChatter('study')
      } else if (!isReplying) {
        showChatter('idle')
      }
    }, 45_000)
    return () => window.clearInterval(timer)
  }, [
    closeChatter,
    isFeeding,
    isReplying,
    isStudying,
    settings.showChatter,
    settingsOpen,
    showChatter,
  ])

  useEffect(() => {
    if (!user) return
    void loadDigitalLifeAgentId()
      .catch(() => {
        // 发送时会再次请求，并在聊天区显示明确错误。
      })
  }, [loadDigitalLifeAgentId, user])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSessionSeconds(
        Math.floor((Date.now() - sessionStartedRef.current) / 1_000),
      )
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setResources((current) => ({
        cpu: clamp(current.cpu + Math.random() * 8 - 4, 16, 52),
        memory: clamp(current.memory + Math.random() * 2.4 - 1.2, 34, 47),
        temperature: clamp(current.temperature + Math.random() - 0.5, 29, 36),
        coolant: clamp(current.coolant + Math.random() * 0.4 - 0.2, 17, 22),
      }))
    }, settings.nodeRefresh * 1_000)
    return () => window.clearInterval(timer)
  }, [settings.nodeRefresh])

  useEffect(() => {
    if (!isStudying) return
    const timer = window.setInterval(() => {
      setStudyElapsed((current) => current + 1)
    }, 1_000)
    return () => window.clearInterval(timer)
  }, [isStudying])

  useEffect(() => {
    if (!isStudying || studyElapsed < studyTotal) return
    setIsStudying(false)
    setManualExpression('study_tired')
    setNeedsHug(true)
    showChatter('study_tired')
    pushLog('STUDY round complete / waiting for petting')
  }, [
    isStudying,
    pushLog,
    showChatter,
    studyElapsed,
    studyTotal,
  ])

  useEffect(() => {
    if (!settingsOpen) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeSettings()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeSettings, settingsOpen])

  useEffect(
    () => () => {
      if (temporaryTimerRef.current !== null) {
        window.clearTimeout(temporaryTimerRef.current)
      }
      if (pinchClearTimerRef.current !== null) {
        window.clearTimeout(pinchClearTimerRef.current)
      }
      if (chatterHideTimerRef.current !== null) {
        window.clearTimeout(chatterHideTimerRef.current)
      }
      feedTimersRef.current.forEach((timer) => window.clearTimeout(timer))
    },
    [],
  )

  const ensureConversation = useCallback(async () => {
    if (conversationIdRef.current) return conversationIdRef.current
    if (conversationStartRef.current) return conversationStartRef.current

    const startPromise = (async () => {
      const assistantId = await loadDigitalLifeAgentId()

      const started = await startConversation(assistantId)
      const conversationId = started.data?.uuid
      if (started.status !== 200 || !conversationId) {
        throw new Error(started.info || '创建对话失败')
      }

      conversationIdRef.current = conversationId
      localStorage.setItem(CONVERSATION_KEY, conversationId)
      return conversationId
    })()

    conversationStartRef.current = startPromise
    try {
      return await startPromise
    } finally {
      conversationStartRef.current = null
    }
  }, [conversationIdRef, loadDigitalLifeAgentId])

  const handleSend = useCallback(async () => {
    const text = input.trim()
    if (
      !text ||
      isReplying ||
      isStartingChat ||
      historyLoading ||
      !user
    ) {
      return
    }

    setError('')
    setStartError('')
    setIsStartingChat(true)
    try {
      const conversationId = await ensureConversation()
      pushLog('CHAT  message sent to /client/chat')
      send(text, { uuid: conversationId })
      setInput('')
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '对话初始化失败，请重试'
      setStartError(message)
      pushLog(`ERROR chat init failed / ${message}`)
    } finally {
      setIsStartingChat(false)
    }
  }, [
    ensureConversation,
    historyLoading,
    input,
    isReplying,
    isStartingChat,
    pushLog,
    send,
    setError,
    user,
  ])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void handleSend()
    }
  }

  const resetConversation = useCallback(() => {
    stop()
    setStartError('')
    conversationIdRef.current = ''
    setHistoryMessages([])
    localStorage.removeItem(CONVERSATION_KEY)
    setEmotion(IDLE_EMOTION)
    setManualExpression(null)
    setInput('')
    setNeedsHug(false)
    setIsStudying(false)
    setStudyElapsed(0)
    closeChatter()
    pushLog('CHAT  new local conversation')
  }, [
    closeChatter,
    conversationIdRef,
    pushLog,
    setHistoryMessages,
    stop,
  ])

  const handleScenePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!settings.mouseTracking || !sceneRef.current) return
      const bounds = sceneRef.current.getBoundingClientRect()
      const x = (event.clientX - (bounds.left + bounds.width / 2)) / bounds.width
      const y = (event.clientY - (bounds.top + bounds.height / 2)) / bounds.height
      const distance = 10 * (settings.motion / 100)
      sceneRef.current.style.setProperty(
        '--dl-look-x',
        `${clamp(x * distance * 1.6, -distance, distance)}px`,
      )
      sceneRef.current.style.setProperty(
        '--dl-look-y',
        `${clamp(y * distance, -distance, distance)}px`,
      )
    },
    [settings.motion, settings.mouseTracking],
  )

  const resetScenePointer = useCallback(() => {
    sceneRef.current?.style.setProperty('--dl-look-x', '0px')
    sceneRef.current?.style.setProperty('--dl-look-y', '0px')
  }, [])

  // 闲置提醒：两分半没动静，她主动开口（复用现有 ambient 气泡）
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (isReplying || settingsOpen || chatter.visible) return
      showChatter('idle')
    }, 150_000)
    return () => window.clearInterval(timer)
  }, [chatter.visible, isReplying, settingsOpen, showChatter])

  return (
    <div
      className="dl-page relative h-full min-h-[560px] w-full overflow-hidden"
      style={pageStyle}
    >
      <div className="dl-background" aria-hidden="true" />
      <div className="dl-vignette" aria-hidden="true" />
      {settings.showParticles && (
        <div className="dl-dust" aria-hidden="true">
          {PARTICLES.map((particle, index) => (
            <i
              key={index}
              style={
                {
                  left: particle.left,
                  top: particle.top,
                  width: particle.size,
                  height: particle.size,
                  animationDelay: particle.delay,
                  animationDuration: particle.duration,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      <BrandBar
        sessionSeconds={sessionSeconds}
        memory={resources.memory}
        mood={mood}
        alertActive={
          effectiveExpression === 'crying' ||
          effectiveExpression === 'asking_hug' ||
          effectiveExpression === 'study_tired'
        }
        onOpenSettings={openSettings}
      />

      <div
        ref={sceneRef}
        className="dl-scene"
        onPointerMove={handleScenePointerMove}
        onPointerLeave={resetScenePointer}
      >
        <div className="dl-character-stage" onDoubleClick={hugCharacter}>
          <div
            key={motion?.key ?? 'static'}
            className={cn(
              'dl-character-motion',
              motion && `is-${motion.kind}`,
            )}
          >
            <CharacterCanvas
              expression={effectiveExpression}
              label={EXPRESSION_LABEL[effectiveExpression]}
            />
            <button
              type="button"
              className="dl-hit-zone dl-head-zone"
              aria-label="摸摸图鲸鲸的头"
              title="摸摸头"
              disabled={!settings.enablePet}
              onPointerDown={petCharacter}
            />
            <button
              type="button"
              className="dl-hit-zone dl-cheek-zone dl-left-cheek"
              aria-label="轻轻捏图鲸鲸的左脸"
              title="捏脸"
              disabled={!settings.enablePinch || isFeeding}
              onClick={pinchCharacter}
            />
            <button
              type="button"
              className="dl-hit-zone dl-cheek-zone dl-right-cheek"
              aria-label="轻轻捏图鲸鲸的右脸"
              title="捏脸"
              disabled={!settings.enablePinch || isFeeding}
              onClick={pinchCharacter}
            />
          </div>
        </div>
        <div className="dl-scene-caption" aria-live="polite">
          <span>{EXPRESSION_DESCRIPTION[displayExpression]}</span>
          <small>DEEPSEEK · DIGITAL LIFE</small>
        </div>
      </div>

      {settings.showClock && (
        <ClockFooter now={now} sessionSeconds={sessionSeconds} />
      )}

      {settings.showChatter && !settingsOpen && (
        <ChatterBubble
          chatter={chatter}
          onClose={closeChatter}
          onReply={(text) => {
            setInput(text)
            requestAnimationFrame(() => {
              document
                .querySelector<HTMLTextAreaElement>('.dl-inline-chat textarea')
                ?.focus()
            })
          }}
        />
      )}

      <DigitalLifeSidePanel
        settings={settings}
        expression={displayExpression}
        resources={resources}
      />

      <RuntimeConsole
        logs={logs}
        settings={settings}
        expression={displayExpression}
        isStudying={isStudying}
        studyElapsed={studyElapsed}
        studyTotal={studyTotal}
        isFeeding={isFeeding}
        feedProgress={feedProgress}
        feedStatus={feedStatus}
        showHug={showHug}
        onStudy={startStudy}
        onFeed={startFeeding}
        onHug={hugCharacter}
        onOpenSettings={openSettings}
      />

      {/* 主交互：聊天搬到页面底部中央，不再挤在右侧控制台里 */}
      <div className="dl-composer-dock">
        <DigitalLifeChatPanel
          messages={messages}
          historyLoading={historyLoading}
          isReplying={isReplying}
          isPreparing={isStartingChat || historyLoading}
          error={startError || error}
          input={input}
          isLoggedIn={Boolean(user)}
          listRef={messageListRef}
          onInputChange={setInput}
          onKeyDown={handleKeyDown}
          onSend={() => void handleSend()}
          onStop={stop}
          onLogin={() => navigate('/login')}
          onRetry={
            startError
              ? () => void handleSend()
              : retry
          }
          onReset={resetConversation}
        />
      </div>

      <QuickActions
        isStudying={isStudying}
        isFeeding={isFeeding}
        showHug={showHug}
        onStudy={startStudy}
        onFeed={startFeeding}
        onHug={hugCharacter}
        onOpenSettings={openSettings}
      />

      <div className="dl-status-rail" aria-hidden="true">
        <span>
          <i />
          REACT RENDERER
        </span>
        <span>
          <Volume2 />
          LOCAL SCENE
        </span>
        <span>
          <Clock3 />
          {formatClock(now)}
        </span>
      </div>

      {settingsOpen && (
        <DigitalLifeSettings
          settings={settings}
          onChange={updateSetting}
          onClose={closeSettings}
          onReset={resetSettings}
        />
      )}
    </div>
  )
}
