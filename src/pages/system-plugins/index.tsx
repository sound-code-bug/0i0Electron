import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Bot,
  CalendarClock,
  Database,
  FolderOpen,
  Globe,
  Loader2,
  MessageCircle,
  Monitor,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { getSkills, type Skill } from '@/services/api/client-characters'
import {
  SYSTEM_PLUGIN_CATEGORIES,
  SYSTEM_PLUGINS,
  getDisabledSystemPlugins,
  setSystemPluginEnabled,
  type SystemPluginMeta,
} from '@/services/system-plugin-catalog'

const PLUGIN_ICONS: Record<string, LucideIcon> = {
  browser: Globe,
  desktopGui: Monitor,
  desktopFiles: FolderOpen,
  wechatGateway: MessageCircle,
  memory: Database,
  schedule: CalendarClock,
  personal: Users,
}

function Toggle({
  enabled,
  onChange,
  label,
}: {
  enabled: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={() => onChange(!enabled)}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
        enabled ? 'bg-(--color-accent)' : 'bg-(--color-border)'
      }`}
    >
      <span
        className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform ${
          enabled ? 'left-[18px]' : 'left-0.5'
        }`}
      />
    </button>
  )
}

function PluginCard({
  plugin,
  enabled,
  onToggle,
  system = false,
}: {
  plugin: SystemPluginMeta
  enabled: boolean
  onToggle?: (next: boolean) => void
  system?: boolean
}) {
  const Icon = PLUGIN_ICONS[plugin.key] ?? Sparkles
  return (
    <article
      className={`flex h-full flex-col rounded-2xl border bg-(--color-bg-secondary)/60 p-4 transition-all ${
        enabled
          ? 'border-(--color-border) hover:border-(--color-accent)/30'
          : 'border-(--color-border)/60 opacity-55'
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/12 text-(--color-accent)">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13px] font-semibold">{plugin.label}</h3>
            {!enabled && (
              <span className="shrink-0 rounded-full bg-(--color-bg-primary) px-1.5 py-0.5 text-[9px] text-(--color-text-secondary)">
                已关闭
              </span>
            )}
            {system && (
              <span className="shrink-0 rounded-full bg-(--color-bg-primary) px-1.5 py-0.5 text-[9px] text-(--color-text-secondary)">
                系统
              </span>
            )}
          </div>
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-(--color-text-secondary)">
            {plugin.description}
          </p>
        </div>
        {onToggle && (
          <Toggle
            enabled={enabled}
            label={`${enabled ? '关闭' : '开启'}${plugin.label}`}
            onChange={onToggle}
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {plugin.tools.slice(0, 5).map((tool) => (
          <span
            key={tool}
            className="rounded-md bg-(--color-bg-primary) px-1.5 py-0.5 font-mono text-[9px] text-(--color-text-secondary)"
          >
            {tool}
          </span>
        ))}
        {plugin.tools.length > 5 && (
          <span className="px-1 py-0.5 text-[9px] text-(--color-text-secondary)">
            +{plugin.tools.length - 5}
          </span>
        )}
      </div>
    </article>
  )
}

export default function SystemPluginsPage() {
  const navigate = useNavigate()
  const [skills, setSkills] = useState<Skill[]>([])
  const [loading, setLoading] = useState(true)
  const [disabled, setDisabled] = useState<Set<string>>(() => getDisabledSystemPlugins())
  const [category, setCategory] = useState('all')

  useEffect(() => {
    let alive = true
    void getSkills({ source: 'builtin', status: 1, page: 1, pageSize: 100 })
      .then((response) => {
        if (!alive) return
        const list = response.data?.data
        setSkills(Array.isArray(list) ? list : [])
      })
      .catch(() => {
        if (alive) setSkills([])
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const visiblePlugins = useMemo(
    () =>
      category === 'all'
        ? SYSTEM_PLUGINS
        : SYSTEM_PLUGINS.filter((plugin) => plugin.category === category),
    [category],
  )

  const enabledCount = SYSTEM_PLUGINS.length - disabled.size

  const togglePlugin = (key: string, enabled: boolean) => {
    setSystemPluginEnabled(key, enabled)
    setDisabled(getDisabledSystemPlugins())
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-(--color-bg-primary) text-(--color-text-primary)">
      <header className="flex shrink-0 items-start gap-3 border-b border-(--color-border) px-5 py-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          title="返回"
          className="mt-0.5 flex size-8 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-semibold">系统插件</h1>
            <span className="rounded-full bg-(--color-accent)/12 px-2 py-0.5 text-[10px] text-(--color-accent)">
              默认自带
            </span>
          </div>
          <p className="mt-1 text-[12px] text-(--color-text-secondary)">
            客户端内置的能力插件和系统 Skill，无需安装；可以按插件关闭，关闭后不再下发给模型。
          </p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <span className="rounded-full border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary)">
            已开启 {enabledCount}/{SYSTEM_PLUGINS.length}
          </span>
          <span className="rounded-full border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary)">
            系统 Skill {skills.length}
          </span>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          {SYSTEM_PLUGIN_CATEGORIES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setCategory(item.key)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] transition-colors ${
                category === item.key
                  ? 'border-(--color-accent)/50 bg-(--color-accent)/12 text-(--color-accent)'
                  : 'border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <section>
          <div className="mb-3 flex items-center gap-2">
            <Bot className="size-4 text-(--color-accent)" />
            <h2 className="text-[13px] font-semibold">默认能力插件</h2>
            <span className="text-[11px] text-(--color-text-secondary)">
              关闭后对应工具不再下发，决策模型也不会选到
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visiblePlugins.map((plugin) => (
              <PluginCard
                key={plugin.key}
                plugin={plugin}
                enabled={!disabled.has(plugin.key)}
                onToggle={(next) => togglePlugin(plugin.key, next)}
              />
            ))}
          </div>
          {visiblePlugins.length === 0 && (
            <p className="py-10 text-center text-[12px] text-(--color-text-secondary)">
              这个分类下还没有插件
            </p>
          )}
        </section>

        <section className="mt-6">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="size-4 text-(--color-accent)" />
            <h2 className="text-[13px] font-semibold">系统 Skill</h2>
            <span className="text-[11px] text-(--color-text-secondary)">
              source = builtin，默认可用
            </span>
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-10 text-[12px] text-(--color-text-secondary)">
              <Loader2 className="size-4 animate-spin" />
              正在读取系统 Skill…
            </div>
          ) : skills.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-(--color-border) py-10 text-center text-[12px] text-(--color-text-secondary)">
              当前没有额外的 builtin Skill；上面的默认能力插件仍然可用。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {skills.map((skill) => (
                <PluginCard
                  key={`skill-${skill.id}`}
                  system
                  plugin={{
                    key: `skill-${skill.id}`,
                    label: skill.name,
                    description: skill.description || skill.remark || '系统自带 Skill',
                    tools: [
                      skill.category ? `分类：${skill.category}` : 'builtin',
                      skill.version ? `v${skill.version}` : '默认',
                    ],
                    category: 'all',
                    defaultEnabled: true,
                  }}
                  enabled
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
