import { useState } from 'react'
import { ArrowLeft, ChevronDown, Plug, Plus, RotateCw, Star, Trash2, X } from 'lucide-react'
import {
  PROVIDER_PROTOCOL_OPTIONS,
  presetAllowsEmptyKey,
  providerInitials,
  type ProviderPreset,
  type ProviderProtocol,
} from '../model-data'
import { useModelStore, type UserModelProvider } from '@/stores/modelStore'
import ProviderIcon from './ProviderIcon'
import { brandTileStyle } from './brand-tile'
import { isColoredProviderIcon } from '../provider-icons'
import type { SettingsPanelProps } from '../useSettings'
import { reportProviderCheck } from '@/services/api/client-models'

const COMPAT_OPTIONS = [
  { key: 'system_role', label: '不使用 system 角色', desc: '把系统提示并进第一条 user 消息' },
  { key: 'top_p_only', label: '只用 top_p', desc: '不发送 temperature' },
  { key: 'max_tokens_alias', label: 'max_tokens 兼容', desc: '部分中转要求 max_completion_tokens' },
  { key: 'strip_reasoning', label: '丢弃 reasoning 字段', desc: '上游返回非标准思考内容时清掉' },
  { key: 'no_tools', label: '不发送工具定义', desc: '该模型不支持 tools 时勾上，按纯文本运行' },
]

/**
 * 供应商表单：预设和自定义共用一套。
 *
 * 预设只是把名称、地址、协议先填好；字段一律可改，因为中转和自建服务的
 * 地址经常和官方文档不一致。
 */
export default function ModelProviderForm({
  preset,
  provider,
  onBack,
  onSaved,
  notify,
}: {
  preset?: ProviderPreset
  provider?: UserModelProvider
  onBack: () => void
  onSaved: (name: string) => void
  notify: SettingsPanelProps['notify']
}) {
  const addProvider = useModelStore((state) => state.addProvider)
  const updateProvider = useModelStore((state) => state.updateProvider)
  const removeProvider = useModelStore((state) => state.removeProvider)
  // 已保存过的供应商才有服务端 id，探测结果只能回报给它们
  const remoteId = provider?.remoteId

  const [name, setName] = useState(provider?.name ?? preset?.name ?? '')
  const [protocol, setProtocol] = useState<ProviderProtocol>(
    provider?.protocol ?? preset?.protocol ?? 'chat',
  )
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? preset?.baseUrl ?? '')
  const [apiKeys, setApiKeys] = useState<string[]>(
    provider?.apiKeys?.length ? provider.apiKeys : [''],
  )
  const [models, setModels] = useState(provider?.models ?? [])
  const [headers, setHeaders] = useState(provider?.headers ?? [])
  const [compat, setCompat] = useState<Record<string, boolean>>(provider?.compat ?? {})
  const [headersOpen, setHeadersOpen] = useState(Boolean(provider?.headers?.length))
  const [compatOpen, setCompatOpen] = useState(
    Boolean(provider?.compat && Object.values(provider.compat).some(Boolean)),
  )
  /** 正在跑哪种探测：只测连通性，还是顺便把模型名拉回来 */
  const [probing, setProbing] = useState<'test' | 'fetch' | null>(null)
  /** 保存/删除进行中：等服务端确认了才提示成功并返回，失败停留在表单 */
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  /*
   * 「从上游获取」拉回来的模型选择弹窗。
   *
   * 上游动辄几十个模型，直接全并进来会把列表塞爆，所以先给一份带勾选的清单，
   * 用户勾完点「更新列表」才写进模型目录。
   */
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerNames, setPickerNames] = useState<string[]>([])
  const [pickerChecked, setPickerChecked] = useState<Set<string>>(new Set())
  const [pickerKeyword, setPickerKeyword] = useState('')

  const isEditing = Boolean(provider)
  const color = preset?.color ?? '#8b8b93'
  // 中文标题直接连着写，名字是英文才补一个空格（「添加 Anthropic」）
  const displayName = name.trim() || preset?.name || '自定义供应商'
  const title = `${isEditing ? '编辑' : '添加'}${/^[A-Za-z0-9]/.test(displayName) ? ' ' : ''}${displayName}`
  const subtitle =
    preset?.keyHint ?? '任意 OpenAI / Anthropic / Gemini 兼容接口'

  /** 表格里改一格：模型标识或展示名 */
  const updateModelAt = (index: number, patch: { name?: string; displayName?: string }) => {
    setModels((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const addEmptyModel = () => {
    setModels((prev) => [...prev, { name: '', isDefault: prev.length === 0 }])
  }

  const removeModelAt = (index: number) => {
    setModels((prev) => {
      const next = prev.filter((_, i) => i !== index)
      if (next.length > 0 && !next.some((item) => item.isDefault)) {
        next[0] = { ...next[0], isDefault: true }
      }
      return next
    })
  }

  /** 点星标：把该模型调到第一位并设为默认（默认就是第一条），保存时落服务端 */
  const starModelAt = (index: number) => {
    setModels((prev) => {
      if (index <= 0 || index >= prev.length) return prev
      const next = [prev[index], ...prev.filter((_, i) => i !== index)]
      return next.map((item, i) => ({ ...item, isDefault: i === 0 }))
    })
  }

  /** 上游模型清单里参与搜索/展示的部分 */
  const pickerVisible = pickerNames.filter((name) =>
    pickerKeyword.trim() === '' ? true : name.toLowerCase().includes(pickerKeyword.trim().toLowerCase()),
  )
  const pickerAllChecked =
    pickerVisible.length > 0 && pickerVisible.every((name) => pickerChecked.has(name))

  const togglePickerAll = (checked: boolean) => {
    setPickerChecked((prev) => {
      const next = new Set(prev)
      for (const name of pickerVisible) {
        if (checked) next.add(name)
        else next.delete(name)
      }
      return next
    })
  }

  const togglePickerOne = (name: string, checked: boolean) => {
    setPickerChecked((prev) => {
      const next = new Set(prev)
      if (checked) next.add(name)
      else next.delete(name)
      return next
    })
  }

  /** 把勾选的模型写进目录：已有的保留展示名，新加的默认用标识当展示名 */
  const applyPicker = () => {
    const picked = pickerNames.filter((name) => pickerChecked.has(name))
    if (picked.length === 0) {
      notify('至少勾选一个模型', 'error')
      return
    }

    setModels((prev) => {
      const existing = new Map(
        prev.filter((item) => item.name.trim() !== '').map((item) => [item.name, item]),
      )
      const next = picked.map(
        (name) => existing.get(name) ?? { name, displayName: name, isDefault: false },
      )
      // 之前星标的默认模型还在清单里就继续排第一，别被上游顺序顶掉
      const starred = prev.find((item) => item.isDefault && picked.includes(item.name))
      const ordered = starred
        ? [next.find((item) => item.name === starred.name)!, ...next.filter((item) => item.name !== starred.name)]
        : next
      return ordered.map((item, i) => ({ ...item, isDefault: i === 0 }))
    })
    setPickerOpen(false)
    notify(`已更新模型列表，共 ${picked.length} 个`)
  }

  /**
   * 连通性探测：用填好的地址和第一个 Key 真的发一次请求。
   *
   * 桌面端在主进程里发（渲染进程会被 CORS 拦掉），所以浏览器预览里用不了。
   * 「从上游获取」会把返回的模型名并进上面的标签，省得照文档手抄。
   */
  const probeProvider = async (mode: 'test' | 'fetch') => {
    const url = baseUrl.trim()
    if (!url) {
      notify('先填地址', 'error')
      return
    }
    if (!window.modelProvider) {
      notify('测试连接只在桌面客户端里可用', 'error')
      return
    }

    const key = apiKeys.map((item) => item.trim()).find(Boolean) ?? ''
    setProbing(mode)
    try {
      const result = await window.modelProvider.probe({ baseUrl: url, apiKey: key, protocol })

      /*
       * 把探测结果回报给服务端（只报状态码与成功与否，不报 Key）。
       * 后台靠它统计「哪些地址填了但连不通」，用户换设备时也能看到上次的探测结果。
       */
      if (remoteId) {
        void reportProviderCheck(remoteId, {
          http_status: result.status,
          ok: result.ok,
        }).catch(() => undefined)
      }

      if (!result.ok) {
        notify(`${result.message}${result.status ? `（HTTP ${result.status}）` : ''}`, 'error')
        return
      }
      if (mode === 'fetch') {
        if (result.models.length === 0) {
          notify('连接正常，但上游没有返回模型列表')
          return
        }
        // 先让用户挑，别把几十个模型一次性倒进目录
        setPickerNames(result.models)
        setPickerChecked(
          new Set(models.map((item) => item.name.trim()).filter(Boolean)),
        )
        setPickerKeyword('')
        setPickerOpen(true)
        notify(`连接正常，上游有 ${result.models.length} 个模型`)
        return
      }
      notify(result.message)
    } catch (error) {
      notify(`测试失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setProbing(null)
    }
  }

  const save = async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      notify('先给供应商起个名字', 'error')
      return
    }
    const url = baseUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      notify('地址要以 http:// 或 https:// 开头', 'error')
      return
    }
    const cleanedKeys = apiKeys.map((key) => key.trim()).filter(Boolean)
    if (cleanedKeys.length === 0 && !presetAllowsEmptyKey(preset?.id)) {
      notify('填一个 API Key', 'error')
      return
    }
    // 表格里可能留了空行，保存前清掉
    const cleanedModels = models
      .map((item) => ({
        ...item,
        name: item.name.trim(),
        displayName: item.displayName?.trim() || undefined,
      }))
      .filter((item) => item.name !== '')
      // 默认就是第一条：星标调序后第一条即默认，其余清掉标记
      .map((item, i) => ({ ...item, isDefault: i === 0 }))

    if (cleanedModels.length === 0) {
      notify('至少添加一个模型名', 'error')
      return
    }
    const seenNames = new Set<string>()
    for (const item of cleanedModels) {
      if (seenNames.has(item.name)) {
        notify(`模型标识重复：${item.name}`, 'error')
        return
      }
      seenNames.add(item.name)
    }

    const payload = {
      presetId: preset?.id,
      name: trimmedName,
      protocol,
      baseUrl: url,
      apiKeys: cleanedKeys,
      models: cleanedModels,
      headers: headers.filter((item) => item.name.trim()),
      compat,
    }

    if (busy) return
    setBusy('save')
    try {
      if (provider) {
        await updateProvider(provider.id, payload)
        notify(`已更新「${trimmedName}」`)
      } else {
        await addProvider(payload)
        notify(`已添加「${trimmedName}」`)
      }
      onSaved(trimmedName)
    } catch (error) {
      // 服务端没确认就不报成功、不返回，表单内容原样留着改完再存
      notify(`保存失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    if (!provider || busy) return
    if (!window.confirm(`删除「${provider.name}」？已选它的对话会回到角色默认模型。`)) return
    setBusy('remove')
    try {
      await removeProvider(provider.id)
      notify(`已删除「${provider.name}」`)
      onBack()
    } catch (error) {
      notify(`删除失败：${error instanceof Error ? error.message : String(error)}`, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col">
      {/* 页头：返回 + 品牌图标 + 标题 */}
      <header className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回模型列表"
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </button>
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border text-[12px] font-bold"
          style={brandTileStyle(color, isColoredProviderIcon(preset?.id))}
        >
          {preset ? (
            <ProviderIcon presetId={preset.id} size={18} fallback={providerInitials(preset.name)} />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-semibold tracking-[-0.01em] text-(--color-text-primary)">
            {title}
          </h2>
          <p className="mt-0.5 truncate text-[12px] text-(--color-text-secondary)">{subtitle}</p>
        </div>
      </header>

      <p className="mb-3 text-[11px] tracking-[0.04em] text-(--color-text-muted)">连接</p>

      <div className="mb-5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-5 max-md:grid-cols-1">
        <label className="flex flex-col gap-2">
          <span className="text-[12px] font-medium text-(--color-text-primary)">名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如 DeepSeek / 自建中转"
            className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
          />
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-[12px] font-medium text-(--color-text-primary)">协议</span>
          <div className="inline-flex w-fit rounded-[10px] bg-(--color-sidebar-hover) p-0.5">
            {PROVIDER_PROTOCOL_OPTIONS.map((option) => {
              const active = option.value === protocol
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setProtocol(option.value)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12px] transition-colors ${
                    active
                      ? 'bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-sm'
                      : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <label className="mb-5 flex flex-col gap-2">
        <span className="text-[12px] font-medium text-(--color-text-primary)">地址</span>
        <input
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="https://api.example.com/v1"
          className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
        />
      </label>

      <div className="mb-5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-medium text-(--color-text-primary)">API Key</span>
          <span className="text-[11px] text-(--color-text-secondary)">多个自动轮换</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setApiKeys((prev) => [...prev, ''])}
            className="flex cursor-pointer items-center gap-1 text-[12px] text-(--color-accent) transition-opacity hover:opacity-80"
          >
            <Plus className="size-3" aria-hidden="true" />
            再加一个 Key
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {apiKeys.map((key, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                value={key}
                onChange={(event) =>
                  setApiKeys((prev) => prev.map((item, i) => (i === index ? event.target.value : item)))
                }
                type="password"
                placeholder="sk-..."
                autoComplete="off"
                aria-label={`API Key ${index + 1}`}
                className="h-10 w-full rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[13px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
              />
              {apiKeys.length > 1 && (
                <button
                  type="button"
                  onClick={() => setApiKeys((prev) => prev.filter((_, i) => i !== index))}
                  aria-label={`删除第 ${index + 1} 个 Key`}
                  className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mb-5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-medium text-(--color-text-primary)">模型</span>
          <span className="text-[11px] text-(--color-text-secondary)">{models.length}</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => void probeProvider('test')}
            disabled={probing !== null}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plug className="size-3" aria-hidden="true" />
            {probing === 'test' ? '测试中…' : '测试连接'}
          </button>
          <button
            type="button"
            onClick={() => void probeProvider('fetch')}
            disabled={probing !== null}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCw className="size-3" aria-hidden="true" />
            {probing === 'fetch' ? '获取中…' : '从上游获取'}
          </button>
        </div>

        <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-2.5">
          {models.length === 0 ? (
            <p className="px-1 py-3 text-center text-[11.5px] text-(--color-text-muted)">
              还没有模型。点「添加模型」手填，或用右上角「从上游获取」拉一份清单。
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {models.map((item, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    value={item.name}
                    onChange={(event) => updateModelAt(index, { name: event.target.value })}
                    placeholder="模型标识，例如 grok-4.5"
                    aria-label={`第 ${index + 1} 个模型标识`}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2.5 text-[12.5px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
                  />
                  <input
                    value={item.displayName ?? ''}
                    onChange={(event) => updateModelAt(index, { displayName: event.target.value })}
                    placeholder="显示名，留空用标识"
                    aria-label={`第 ${index + 1} 个模型显示名`}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2.5 text-[12.5px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
                  />
                  <button
                    type="button"
                    onClick={() => starModelAt(index)}
                    aria-label={index === 0 ? '当前默认模型' : `把第 ${index + 1} 个模型设为默认`}
                    aria-pressed={index === 0}
                    title={index === 0 ? '默认模型（第一条）' : '设为默认（移到第一位）'}
                    className={`flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-(--color-sidebar-hover) ${
                      index === 0 ? 'text-(--color-accent)' : 'text-(--color-text-muted) hover:text-(--color-text-primary)'
                    }`}
                  >
                    <Star className="size-3.5" fill={index === 0 ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeModelAt(index)}
                    aria-label={`删除第 ${index + 1} 个模型`}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-muted) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={addEmptyModel}
            className="mt-2 flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1 text-[12px] text-(--color-accent) transition-opacity hover:opacity-80"
          >
            <Plus className="size-3" aria-hidden="true" />
            添加模型
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-(--color-text-secondary)">
          点星标把模型移到第一位并设为默认模型，保存后同步到服务器；显示名只影响界面，发给上游的始终是左边的模型标识。
        </p>
      </div>

      {/* 兼容选项只给自定义供应商：预设那几家协议是知道的 */}
      {!preset && (
        <div className="mb-2.5">
          <button
            type="button"
            onClick={() => setCompatOpen((value) => !value)}
            aria-expanded={compatOpen}
            className="flex h-12 w-full cursor-pointer items-center gap-2 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3.5 transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <ChevronDown
              className={`size-3.5 text-(--color-text-muted) transition-transform ${compatOpen ? 'rotate-90' : ''}`}
              aria-hidden="true"
            />
            <span className="text-[13px] font-medium text-(--color-text-primary)">兼容选项</span>
            <span className="flex-1 text-right text-[11px] text-(--color-text-secondary)">
              默认全部关闭，上游报错时按需开启
            </span>
          </button>
          {compatOpen && (
            <div className="mt-2 flex flex-col gap-1 rounded-[10px] border border-(--color-border) p-2">
              {COMPAT_OPTIONS.map((option) => {
                const checked = Boolean(compat[option.key])
                return (
                  <label
                    key={option.key}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-(--color-sidebar-hover)"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setCompat((prev) => ({ ...prev, [option.key]: event.target.checked }))
                      }
                      className="size-3.5 accent-(--color-accent)"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] text-(--color-text-primary)">{option.label}</span>
                      <span className="mt-0.5 block text-[11px] text-(--color-text-secondary)">
                        {option.desc}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </div>
      )}

      <div className="mb-5">
        <button
          type="button"
          onClick={() => setHeadersOpen((value) => !value)}
          aria-expanded={headersOpen}
          className="flex h-12 w-full cursor-pointer items-center gap-2 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) px-3.5 transition-colors hover:bg-(--color-sidebar-hover)"
        >
          <ChevronDown
            className={`size-3.5 text-(--color-text-muted) transition-transform ${headersOpen ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          <span className="text-[13px] font-medium text-(--color-text-primary)">自定义请求头</span>
          <span className="flex-1 text-right text-[11px] text-(--color-text-secondary)">
            按需附加鉴权或租户请求头
          </span>
        </button>
        {headersOpen && (
          <div className="mt-2 flex flex-col gap-2 rounded-[10px] border border-(--color-border) p-2.5">
            {headers.map((header, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  value={header.name}
                  onChange={(event) =>
                    setHeaders((prev) =>
                      prev.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)),
                    )
                  }
                  placeholder="Header 名，例如 X-Tenant-Id"
                  aria-label={`请求头 ${index + 1} 名称`}
                  className="h-9 w-full rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2.5 text-[12px] text-(--color-text-primary) outline-none focus:border-(--color-accent)/60"
                />
                <input
                  value={header.value}
                  onChange={(event) =>
                    setHeaders((prev) =>
                      prev.map((item, i) => (i === index ? { ...item, value: event.target.value } : item)),
                    )
                  }
                  placeholder="值"
                  aria-label={`请求头 ${index + 1} 的值`}
                  className="h-9 w-full rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2.5 text-[12px] text-(--color-text-primary) outline-none focus:border-(--color-accent)/60"
                />
                <button
                  type="button"
                  onClick={() => setHeaders((prev) => prev.filter((_, i) => i !== index))}
                  aria-label={`删除请求头 ${index + 1}`}
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setHeaders((prev) => [...prev, { name: '', value: '' }])}
              className="flex w-fit cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-(--color-accent) transition-opacity hover:opacity-80"
            >
              <Plus className="size-3" aria-hidden="true" />
              添加请求头
            </button>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-4 border-t border-(--color-border) pt-4">
        {isEditing ? (
          <button
            type="button"
            onClick={() => void remove()}
            disabled={busy !== null}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-red-500 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            {busy === 'remove' ? '删除中…' : '删除供应商'}
          </button>
        ) : (
          <span className="text-[11px] text-(--color-text-secondary)">
            保存后可以在对话里选择它的模型
          </span>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={busy !== null}
            className="h-9 cursor-pointer rounded-lg px-4 text-[13px] text-(--color-text-primary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) disabled:cursor-not-allowed disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy !== null}
            className="h-9 cursor-pointer rounded-lg bg-(--color-accent) px-4 text-[13px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'save' ? '保存中…' : isEditing ? '保存' : '添加供应商'}
          </button>
        </div>

      {/* 从上游获取后的模型选择弹窗 */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="选择模型"
        >
          <div className="flex max-h-[76vh] w-[min(32rem,100%)] flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl">
            <header className="flex items-center justify-between border-b border-(--color-border) px-4 py-3">
              <span className="text-[14px] font-medium text-(--color-text-primary)">选择模型</span>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="关闭"
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </header>

            <p className="px-4 pt-3 text-[11.5px] leading-relaxed text-(--color-text-secondary)">
              以下是模型提供商的可用模型，勾选的模型即为模型列表。
            </p>

            <div className="flex items-center gap-3 px-4 pt-3">
              <input
                value={pickerKeyword}
                onChange={(event) => setPickerKeyword(event.target.value)}
                placeholder="搜索模型"
                aria-label="搜索模型"
                className="h-9 min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[12.5px] text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent)/60"
              />
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[12px] text-(--color-text-secondary)">
                <input
                  type="checkbox"
                  checked={pickerAllChecked}
                  onChange={(event) => togglePickerAll(event.target.checked)}
                  className="size-3.5 accent-(--color-accent)"
                />
                全选
              </label>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
              {pickerVisible.length === 0 ? (
                <p className="py-6 text-center text-[11.5px] text-(--color-text-muted)">没有匹配的模型</p>
              ) : (
                <div className="flex flex-col">
                  {pickerVisible.map((name) => (
                    <label
                      key={name}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-2 text-[12.5px] text-(--color-text-primary) transition-colors hover:bg-(--color-sidebar-hover)"
                    >
                      <input
                        type="checkbox"
                        checked={pickerChecked.has(name)}
                        onChange={(event) => togglePickerOne(name, event.target.checked)}
                        className="size-3.5 shrink-0 accent-(--color-accent)"
                      />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <footer className="flex items-center justify-between border-t border-(--color-border) px-4 py-3">
              <span className="text-[11px] text-(--color-text-muted)">已选 {pickerChecked.size} 个</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="h-9 cursor-pointer rounded-lg px-4 text-[13px] text-(--color-text-primary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover)"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={applyPicker}
                  className="h-9 cursor-pointer rounded-lg bg-(--color-accent) px-4 text-[13px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90"
                >
                  更新列表
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
