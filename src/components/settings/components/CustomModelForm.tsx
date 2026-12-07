import { useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  GripVertical,
  Info,
  Loader2,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  SelectItem,
  SelectPopup,
  SelectRoot,
  SelectTrigger,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useModelStore, type ApiFormat, type CustomModelEntry } from '@/stores/modelStore'
import ModelSelectDialog from './ModelSelectDialog'
import type { SettingsPanelProps } from '../useSettings'

/** 接口格式：决定请求路径怎么补 */
const API_FORMATS: { value: ApiFormat; label: string; path: string }[] = [
  { value: 'openai-chat', label: 'OpenAI Chat Completions 格式', path: '/chat/completions' },
  { value: 'openai-responses', label: 'OpenAI Responses 格式', path: '/responses' },
  { value: 'anthropic', label: 'Anthropic Messages 格式', path: '/v1/messages' },
  { value: 'gemini', label: 'Gemini 格式', path: '/v1beta/models' },
]

/** 模型系列：不同系列的 prompt 与超参默认值不一样 */
const MODEL_SERIES = ['默认', 'DeepSeek', 'Qwen 通义', 'GLM 智谱', 'Claude', 'Gemini', 'Kimi', '其他']

const CONTEXT_INPUT_PRESETS = ['128k', '256k', '512k', '1M']
const CONTEXT_OUTPUT_PRESETS = ['4k', '16k', '32k', '128k']

/** 「128k」「1M」这类简写换算成 token 数 */
function parseTokenPreset(value: string): number | undefined {
  const text = value.trim().toLowerCase()
  const match = /^(\d+(?:\.\d+)?)\s*([km]?)$/.exec(text)
  if (!match) return undefined
  const amount = Number(match[1])
  if (Number.isNaN(amount)) return undefined
  return Math.round(amount * (match[2] === 'm' ? 1_000_000 : match[2] === 'k' ? 1000 : 1))
}

function numberOrUndefined(value: string): number | undefined {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * 自定义模型表单。
 *
 * 一条记录就是一个模型：地址、模型 ID、Key 和采样参数都挂在这条上，
 * 适合自建服务、中转站，或者某个供应商下只想接一个模型的情况。
 */
export default function CustomModelForm({
  model,
  onBack,
  onSaved,
  notify,
}: {
  /** 编辑已有条目；不传就是新建 */
  model?: CustomModelEntry
  onBack: () => void
  onSaved: () => void
  notify: SettingsPanelProps['notify']
}) {
  const addCustomModel = useModelStore((state) => state.addCustomModel)
  const updateCustomModel = useModelStore((state) => state.updateCustomModel)
  const removeCustomModel = useModelStore((state) => state.removeCustomModel)

  const [format, setFormat] = useState<ApiFormat>(model?.format ?? 'openai-chat')
  const [baseUrl, setBaseUrl] = useState(model?.baseUrl ?? '')
  const [fullUrl, setFullUrl] = useState(model?.fullUrl ?? false)
  /**
   * 模型目录：一条自定义供应商记录下可以挂多个模型，
   * 每个模型有自己的 ID 和展示名。
   */
  const [modelRows, setModelRows] = useState<
    Array<{ key: string; id: string; displayName: string }>
  >(
    model
      ? [
          {
            key: 'existing',
            id: model.modelId,
            displayName: model.displayName ?? '',
          },
        ]
      : [],
  )
  const [apiKey, setApiKey] = useState(model?.apiKey ?? '')
  const [keyVisible, setKeyVisible] = useState(false)

  const [advancedOpen, setAdvancedOpen] = useState(Boolean(model))
  const [series, setSeries] = useState(model?.series ?? '默认')
  const [contextInput, setContextInput] = useState(
    model?.contextInput ? String(model.contextInput) : '',
  )
  const [contextOutput, setContextOutput] = useState(
    model?.contextOutput ? String(model.contextOutput) : '',
  )
  const [toolRounds, setToolRounds] = useState(String(model?.toolRounds ?? 200))
  const [vision, setVision] = useState(model?.vision ?? true)
  const [thinkingParam, setThinkingParam] = useState(model?.thinkingParam ?? '')
  const [thinkingValues, setThinkingValues] = useState<string[]>(
    model?.thinkingValues ?? ['默认', '关闭'],
  )
  const [draftThinking, setDraftThinking] = useState('')
  const [temperature, setTemperature] = useState(
    model?.temperature !== undefined ? String(model.temperature) : '',
  )
  const [topP, setTopP] = useState(model?.topP !== undefined ? String(model.topP) : '')
  const [topK, setTopK] = useState(model?.topK !== undefined ? String(model.topK) : '')

  const [probing, setProbing] = useState(false)

  /** 从上游拉到的模型列表；null 表示还没拉过 */
  const [upstreamModels, setUpstreamModels] = useState<string[] | null>(null)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  /**
   * 列表对应的「地址 + Key + 格式」指纹。
   * 用户改了地址或换了 Key，旧列表就不能再用了，必须重新拉。
   */
  const [fetchedSignature, setFetchedSignature] = useState('')

  const isEditing = Boolean(model)
  const currentFormat = API_FORMATS.find((item) => item.value === format) ?? API_FORMATS[0]

  const addThinkingValue = () => {
    const value = draftThinking.trim()
    if (!value) return
    setThinkingValues((prev) => (prev.includes(value) ? prev : [...prev, value]))
    setDraftThinking('')
  }

  const reset = () => {
    setFormat('openai-chat')
    setBaseUrl('')
    setFullUrl(false)
    setModelRows([])
    setApiKey('')
    setSeries('默认')
    setContextInput('')
    setContextOutput('')
    setToolRounds('200')
    setVision(true)
    setThinkingParam('')
    setThinkingValues(['默认', '关闭'])
    setTemperature('')
    setTopP('')
    setTopK('')
    notify('已清空表单')
  }

  /** 连通性测试：真的发一次请求，会消耗少量 token */
  const testConnection = async () => {
    const url = baseUrl.trim().replace(/\/+$/, '')
    if (!/^https?:\/\//i.test(url)) {
      notify('先填一个 http(s) 开头的请求地址', 'error')
      return
    }
    if (!apiKey.trim()) {
      notify('先填 API 密钥', 'error')
      return
    }
    if (!window.modelProvider) {
      notify('测试连通性只在桌面客户端里可用', 'error')
      return
    }
    setProbing(true)
    try {
      const result = await window.modelProvider.probe({
        baseUrl: url,
        apiKey: apiKey.trim(),
        protocol:
          format === 'anthropic' ? 'anthropic' : format === 'gemini' ? 'gemini' : 'chat',
      })
      if (result.ok) {
        notify(
          result.models.length > 0
            ? `连接正常，上游有 ${result.models.length} 个模型`
            : result.message,
        )
      } else {
        notify(`${result.message}${result.status ? `（HTTP ${result.status}）` : ''}`, 'error')
      }
    } catch (error) {
      notify(`测试失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setProbing(false)
    }
  }

  /**
   * 从上游拉模型列表：读的是同一个 /models 接口，和连通性测试共用一份逻辑。
   * 拉不到就明说原因，不静默失败，也不自己编一个模型名填进去。
   */
  const fetchUpstreamModels = async () => {
    const url = baseUrl.trim().replace(/\/+$/, '')
    if (!/^https?:\/\//i.test(url)) {
      notify('先填请求地址，才能拉取模型列表', 'error')
      return
    }
    if (!window.modelProvider) {
      notify('拉取模型列表只在桌面客户端里可用', 'error')
      return
    }
    setFetchingModels(true)
    try {
      const result = await window.modelProvider.probe({
        baseUrl: url,
        apiKey: apiKey.trim(),
        protocol:
          format === 'anthropic' ? 'anthropic' : format === 'gemini' ? 'gemini' : 'chat',
      })
      if (!result.ok) {
        notify(
          `${result.message}${result.status ? `（HTTP ${result.status}）` : ''}`,
          'error',
        )
        return
      }
      if (result.models.length === 0) {
        notify(result.message || '上游没有返回模型列表，手动填模型 ID 即可', 'error')
        return
      }
      setUpstreamModels(result.models)
      setFetchedSignature(`${format}|${url}|${apiKey.trim()}`)
      setPickerOpen(true)
      notify(`已获取 ${result.models.length} 个模型`)
    } catch (error) {
      notify(
        `获取失败：${error instanceof Error ? error.message : String(error)}`,
        'error',
      )
    } finally {
      setFetchingModels(false)
    }
  }

  /**
   * 弹窗点「更新列表」后回写模型目录。
   *
   * 只接管上游确实返回过的那些 ID：用户手动加的行不受影响，
   * 否则一次「更新」会把他手填的模型也清掉。
   */
  const applyPickedModels = (picked: string[]) => {
    const upstreamSet = new Set(upstreamModels ?? [])
    setModelRows((prev) => {
      const manual = prev.filter((row) => !upstreamSet.has(row.id.trim()))
      const byId = new Map(prev.map((row) => [row.id.trim(), row]))
      const fromPicked = picked.map((id, index) => {
        const existing = byId.get(id)
        return (
          existing ?? {
            key: `picked-${index}-${id}`,
            id,
            displayName: '',
          }
        )
      })
      return [...fromPicked, ...manual]
    })
    setPickerOpen(false)
    notify(`模型目录已更新为 ${picked.length} 个`)
  }

  const addEmptyModelRow = () => {
    setModelRows((prev) => [
      ...prev,
      { key: `manual-${Date.now()}-${prev.length}`, id: '', displayName: '' },
    ])
  }

  const updateModelRow = (
    key: string,
    patch: Partial<{ id: string; displayName: string }>,
  ) => {
    setModelRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }

  const removeModelRow = (key: string) => {
    setModelRows((prev) => prev.filter((row) => row.key !== key))
  }

  /** 当前填写的地址与 Key 是否和已拉到的列表对得上 */
  const modelsUpToDate =
    Boolean(upstreamModels?.length) &&
    fetchedSignature ===
      `${format}|${baseUrl.trim().replace(/\/+$/, '')}|${apiKey.trim()}`

  /** 列表还有效就直接开弹窗，否则先重新拉一次 */
  const openModelPicker = () => {
    if (modelsUpToDate) {
      setPickerOpen(true)
      return
    }
    void fetchUpstreamModels()
  }

  const save = async () => {
    const url = baseUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      notify('自定义请求地址要以 http:// 或 https:// 开头', 'error')
      return
    }
    if (/\/$/.test(url) && !fullUrl) {
      notify('地址末尾不要带斜杠', 'error')
      return
    }
    const rows = modelRows.filter((row) => row.id.trim())
    if (rows.length === 0) {
      notify('至少添加一个模型 ID', 'error')
      return
    }
    const seen = new Set<string>()
    for (const row of rows) {
      const id = row.id.trim()
      if (seen.has(id)) {
        notify(`模型 ID 重复：${id}`, 'error')
        return
      }
      seen.add(id)
    }
    if (!apiKey.trim()) {
      notify('填一个 API 密钥', 'error')
      return
    }

    const base = {
      format,
      baseUrl: fullUrl ? url : url.replace(/\/+$/, ''),
      fullUrl,
      apiKey: apiKey.trim(),
      series,
      contextInput: parseTokenPreset(contextInput),
      contextOutput: parseTokenPreset(contextOutput),
      toolRounds: numberOrUndefined(toolRounds) ?? 500,
      vision,
      thinkingParam: thinkingParam.trim() || undefined,
      thinkingValues,
      temperature: numberOrUndefined(temperature),
      topP: numberOrUndefined(topP),
      topK: numberOrUndefined(topK),
    }

    // 保存以服务端为准；失败就停在表单上说清楚，不往本地塞假配置
    try {
      if (model) {
        // 编辑：第一条更新原记录，其余按新模型补进来
        const [first, ...rest] = rows
        await updateCustomModel(model.id, {
          ...base,
          modelId: first.id.trim(),
          displayName: first.displayName.trim() || undefined,
        })
        for (const row of rest) {
          await addCustomModel({
            ...base,
            modelId: row.id.trim(),
            displayName: row.displayName.trim() || undefined,
          })
        }
        notify(
          rest.length > 0
            ? `已保存，并新增 ${rest.length} 个模型`
            : `已保存「${first.displayName.trim() || first.id.trim()}」`,
        )
      } else {
        for (const row of rows) {
          const created = await addCustomModel({
            ...base,
            modelId: row.id.trim(),
            displayName: row.displayName.trim() || undefined,
          })
          if (!created) throw new Error('保存失败')
        }
        notify(
          rows.length > 1 ? `已添加 ${rows.length} 个模型` : '已添加模型',
        )
      }
      onSaved()
    } catch (error) {
      notify(
        `保存失败：${error instanceof Error ? error.message : String(error)}`,
        'error',
      )
      return
    }
  }

  const remove = async () => {
    if (!model) return
    if (!window.confirm(`删除「${model.displayName || model.modelId}」？已选它的对话会回到角色默认模型。`)) {
      return
    }
    try {
      await removeCustomModel(model.id)
      notify('已删除自定义模型')
      onBack()
    } catch (error) {
      notify(
        `删除失败：${error instanceof Error ? error.message : String(error)}`,
        'error',
      )
    }
  }

  return (
    <div className="flex flex-col">
      <header className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回模型列表"
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.01em] text-(--color-text-primary)">
          自定义模型
        </h2>
        {isEditing && (
          <button
            type="button"
            onClick={remove}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-red-500 transition-colors hover:bg-red-500/10"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            删除
          </button>
        )}
      </header>

      {/* API 格式 */}
      <div className="mb-5">
        <label className="mb-2 flex items-center gap-1 text-[12px] font-medium text-(--color-text-primary)">
          <span className="text-red-500">*</span>
          API 格式
        </label>
        <SelectRoot value={format} onValueChange={(value) => setFormat(value as ApiFormat)}>
          <SelectTrigger className="h-10 w-full rounded-[10px] border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] leading-normal">
            <span className="truncate">{currentFormat.label}</span>
          </SelectTrigger>
          <SelectPopup className="w-[var(--anchor-width)]">
            {API_FORMATS.map((item) => (
              <SelectItem key={item.value} value={item.value} className="px-2.5 py-2 text-[12.5px]">
                {item.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </SelectRoot>
      </div>

      {/* 请求地址 */}
      <div className="mb-5">
        <div className="mb-2 flex items-center gap-1">
          <span className="text-red-500">*</span>
          <span className="text-[12px] font-medium text-(--color-text-primary)">自定义请求地址</span>
          <span className="flex-1" />
          <span className="text-[11px] text-(--color-text-secondary)">完整 URL</span>
          <Switch checked={fullUrl} onCheckedChange={setFullUrl} aria-label="完整 URL" />
        </div>
        <p className="mb-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
          {fullUrl
            ? '按你填写的地址原样请求，适合已经把路径写全的端点。'
            : `请填写兼容 OpenAI API 的服务端点地址，不要以斜杠结尾。${currentFormat.path} 将会被补充到你填写的地址末尾。`}
        </p>
        <input
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="例如 https://api.openai.com/v1"
          className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
        />
        <p className="mt-1.5 text-[11px] text-(--color-text-muted)">
          {fullUrl ? '按完整地址请求，不再追加路径' : `会自动补上 ${currentFormat.path}`}
        </p>
      </div>

      {/* 模型目录：和供应商那边同一套表格排版，一行一个模型 */}
      <div className="mb-5">
        <div className="mb-2 flex items-center gap-1">
          <span className="text-red-500">*</span>
          <span className="text-[12px] font-medium text-(--color-text-primary)">
            模型目录
          </span>
          <span className="text-[11px] text-(--color-text-secondary)">
            {modelRows.length}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={openModelPicker}
            disabled={fetchingModels}
            className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-(--color-accent-text) transition-colors hover:bg-(--color-sidebar-hover) disabled:cursor-wait disabled:opacity-60"
          >
            {fetchingModels ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <Plug className="size-3" aria-hidden="true" />
            )}
            {fetchingModels ? '获取中…' : '获取可用模型'}
          </button>
        </div>
        <p className="mb-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
          已自定义模型目录。左边是模型 ID，右边是列表里显示的名字，留空就显示 ID。
        </p>

        <div className="flex flex-col gap-1.5">
          {modelRows.map((row, index) => (
            <div
              key={row.key}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', String(index))
              }}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                event.preventDefault()
                const from = Number(event.dataTransfer.getData('text/plain'))
                if (!Number.isInteger(from) || from === index) return
                setModelRows((prev) => {
                  const next = [...prev]
                  const [moved] = next.splice(from, 1)
                  if (!moved) return prev
                  next.splice(index, 0, moved)
                  return next
                })
              }}
              className="flex items-center gap-1.5 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-1.5"
            >
              <GripVertical
                className="size-3.5 shrink-0 cursor-grab text-(--color-text-muted) active:cursor-grabbing"
                aria-hidden="true"
              />
              <input
                value={row.id}
                onChange={(event) =>
                  updateModelRow(row.key, { id: event.target.value })
                }
                placeholder="模型 ID"
                aria-label="模型 ID"
                className="h-8 min-w-0 flex-1 rounded-md px-2 font-mono text-[12px] text-(--color-text-primary) outline-none placeholder:font-sans placeholder:text-(--color-text-muted) focus:bg-(--color-bg-primary)"
              />
              <input
                value={row.displayName}
                onChange={(event) =>
                  updateModelRow(row.key, {
                    displayName: event.target.value.slice(0, 64),
                  })
                }
                placeholder="展示名称"
                aria-label="展示名称"
                className="h-8 w-[44%] min-w-0 shrink-0 rounded-md px-2 text-[12px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted) focus:bg-(--color-bg-primary)"
              />
              <button
                type="button"
                onClick={() => removeModelRow(row.key)}
                aria-label={`移除 ${row.id || '这个模型'}`}
                className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--color-text-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={addEmptyModelRow}
            className="flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) px-2.5 text-[12px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            添加模型
          </button>
        </div>
      </div>

      {/* API 密钥 */}
      <div className="mb-5">
        <label className="mb-2 flex items-center gap-1 text-[12px] font-medium text-(--color-text-primary)">
          <span className="text-red-500">*</span>
          API 密钥
        </label>
        <div className="relative">
          <input
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            type={keyVisible ? 'text' : 'password'}
            placeholder="请输入 API Key"
            autoComplete="off"
            className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 pr-10 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
          />
          <button
            type="button"
            onClick={() => setKeyVisible((value) => !value)}
            aria-label={keyVisible ? '隐藏密钥' : '显示密钥'}
            className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            {keyVisible ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
        </div>
      </div>

      <div className="mb-5 border-t border-(--color-border)" />

      {/* 高级配置 */}
      <button
        type="button"
        onClick={() => setAdvancedOpen((value) => !value)}
        aria-expanded={advancedOpen}
        className="mb-3 flex w-full cursor-pointer items-center gap-1.5 text-left text-[13px] font-medium text-(--color-text-primary)"
      >
        高级配置
        <ChevronDown
          className={`size-4 text-(--color-text-secondary) transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {advancedOpen && (
        <div className="flex flex-col gap-5">
          {/* 模型系列 */}
          <div>
            <div className="mb-2 text-[12px] font-medium text-(--color-text-primary)">模型系列</div>
            <p className="mb-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
              针对特定模型系列优化了 Prompt 和超参，未选择时使用默认配置。
            </p>
            <SelectRoot value={series} onValueChange={(value) => setSeries(value as string)}>
              <SelectTrigger className="h-10 w-full rounded-[10px] border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] leading-normal">
                <span className="truncate">{series}</span>
              </SelectTrigger>
              <SelectPopup className="w-[var(--anchor-width)]">
                {MODEL_SERIES.map((item) => (
                  <SelectItem key={item} value={item} className="px-2.5 py-2 text-[12.5px]">
                    {item}
                  </SelectItem>
                ))}
              </SelectPopup>
            </SelectRoot>
          </div>

          {/* 上下文窗口 */}
          <div>
            <div className="mb-2 text-[12px] font-medium text-(--color-text-primary)">
              上下文窗口（Token）
            </div>
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-[10px] border border-(--color-border) bg-(--color-sidebar-hover) text-[12px] text-(--color-text-secondary)">
                输入
              </span>
              <input
                value={contextInput}
                onChange={(event) => setContextInput(event.target.value)}
                placeholder="请输入数值，留空则使用最佳默认值"
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
              />
              <div className="flex shrink-0 items-center gap-1">
                {CONTEXT_INPUT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setContextInput(String(parseTokenPreset(preset) ?? ''))}
                    className="cursor-pointer rounded-md px-1.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-[10px] border border-(--color-border) bg-(--color-sidebar-hover) text-[12px] text-(--color-text-secondary)">
                输出
              </span>
              <input
                value={contextOutput}
                onChange={(event) => setContextOutput(event.target.value)}
                placeholder="请输入数值，留空则使用最佳默认值"
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
              />
              <div className="flex shrink-0 items-center gap-1">
                {CONTEXT_OUTPUT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setContextOutput(String(parseTokenPreset(preset) ?? ''))}
                    className="cursor-pointer rounded-md px-1.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 工具调用轮数 */}
          <div>
            <div className="mb-2 text-[12px] font-medium text-(--color-text-primary)">
              工具调用轮数
            </div>
            <input
              value={toolRounds}
              onChange={(event) => setToolRounds(event.target.value)}
              inputMode="numeric"
              className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
            />
          </div>

          {/* 图片输入 */}
          <div>
            <div className="mb-2 flex items-center gap-1 text-[12px] font-medium text-(--color-text-primary)">
              支持图片输入
              <Info className="size-3 text-(--color-text-muted)" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-5">
              {[
                { value: true, label: '支持' },
                { value: false, label: '不支持' },
              ].map((option) => {
                const active = vision === option.value
                return (
                  <label
                    key={option.label}
                    className="flex cursor-pointer items-center gap-2 text-[12.5px] text-(--color-text-primary)"
                  >
                    <span
                      className={`flex size-4 items-center justify-center rounded-full border transition-colors ${
                        active ? 'border-(--color-accent)' : 'border-(--color-border)'
                      }`}
                    >
                      {active && <span className="size-2 rounded-full bg-(--color-accent)" />}
                    </span>
                    <input
                      type="radio"
                      className="sr-only"
                      checked={active}
                      onChange={() => setVision(option.value)}
                    />
                    {option.label}
                  </label>
                )
              })}
            </div>
          </div>

          {/* 思考模式 */}
          <div>
            <div className="mb-2 flex items-center gap-1 text-[12px] font-medium text-(--color-text-primary)">
              思考模式
              <Info className="size-3 text-(--color-text-muted)" aria-hidden="true" />
            </div>
            <p className="mb-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
              根据模型 API 文档填写思考强度参数路径，例如 reasoning_effort 或 reasoning.effort，嵌套字段用点号分隔。下方填写模型支持的强度值，按回车添加。
            </p>
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-10 w-20 shrink-0 items-center justify-center rounded-[10px] border border-(--color-border) bg-(--color-sidebar-hover) text-[12px] text-(--color-text-secondary)">
                参数名
              </span>
              <input
                value={thinkingParam}
                onChange={(event) => setThinkingParam(event.target.value)}
                placeholder="例如 reasoning_effort"
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-20 shrink-0 items-center justify-center rounded-[10px] border border-(--color-border) bg-(--color-sidebar-hover) text-[12px] text-(--color-text-secondary)">
                可选值列表
              </span>
              <div className="flex min-h-10 min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-2 py-1.5">
                {thinkingValues.map((value) => (
                  <span
                    key={value}
                    className="flex h-6 items-center gap-1 rounded-md bg-(--color-sidebar-hover) pl-2 pr-1 text-[11.5px] text-(--color-text-primary)"
                  >
                    {value}
                    <button
                      type="button"
                      onClick={() =>
                        setThinkingValues((prev) => prev.filter((item) => item !== value))
                      }
                      aria-label={`移除 ${value}`}
                      className="flex size-4 cursor-pointer items-center justify-center rounded text-(--color-text-muted) transition-colors hover:text-(--color-text-primary)"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
                <input
                  value={draftThinking}
                  onChange={(event) => setDraftThinking(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addThinkingValue()
                    }
                  }}
                  onBlur={addThinkingValue}
                  placeholder="输入思考强度，如 low、high，回车添加"
                  aria-label="添加思考强度"
                  className="min-w-[9rem] flex-1 bg-transparent text-[12px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted)"
                />
              </div>
            </div>
          </div>

          {/* 采样参数 */}
          <div>
            <div className="mb-2 flex items-center gap-1 text-[12px] font-medium text-(--color-text-primary)">
              采样参数
              <Info className="size-3 text-(--color-text-muted)" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-2">
              {[
                {
                  key: 'temperature',
                  label: 'Temperature',
                  placeholder: '留空使用最佳配置，或输入 0 ~ 2 之间的数值',
                  value: temperature,
                  onChange: setTemperature,
                },
                {
                  key: 'top-p',
                  label: 'Top P',
                  placeholder: '留空使用最佳配置，或输入 0 ~ 1 之间的数值',
                  value: topP,
                  onChange: setTopP,
                },
                {
                  key: 'top-k',
                  label: 'Top K',
                  placeholder: '留空使用最佳配置，或输入 1 ~ 100 之间的数值',
                  value: topK,
                  onChange: setTopK,
                },
              ].map((item) => (
                <div key={item.key} className="flex items-center gap-2">
                  <span className="flex h-10 w-24 shrink-0 items-center justify-center rounded-[10px] border border-(--color-border) bg-(--color-sidebar-hover) text-[12px] text-(--color-text-secondary)">
                    {item.label}
                  </span>
                  <input
                    value={item.value}
                    onChange={(event) => item.onChange(event.target.value)}
                    placeholder={item.placeholder}
                    className="h-10 min-w-0 flex-1 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 底部操作 */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-(--color-border) pt-4">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-(--color-text-muted)">
          <button
            type="button"
            onClick={() => void testConnection()}
            disabled={probing}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plug className="size-3" aria-hidden="true" />
            {probing ? '测试中…' : '测试连通性'}
          </button>
          <span className="flex min-w-0 items-center gap-1">
            <Info className="size-3 shrink-0" aria-hidden="true" />
            连通性测试会发起一次真实请求，会消耗少量模型 Token
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] text-(--color-text-primary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            重置
          </button>
          <button
            type="button"
            onClick={() => void save()}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-4 text-[13px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {isEditing ? '保存' : '添加模型'}
          </button>
        </div>
      </div>

      {/* 从上游拉到的模型：弹窗多选，确认后回写上面的模型目录 */}
      <ModelSelectDialog
        open={pickerOpen}
        models={upstreamModels ?? []}
        initialSelected={modelRows.map((row) => row.id.trim()).filter(Boolean)}
        onCancel={() => setPickerOpen(false)}
        onConfirm={applyPickedModels}
      />
    </div>
  )
}
