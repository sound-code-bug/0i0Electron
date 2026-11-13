import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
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

import { message } from '@/components/ui/message'
import { Switch } from '@/components/ui/switch'
import { getSkills, type Skill } from '@/services/api/client-characters'
import {
  SYSTEM_PLUGIN_CATEGORIES,
  SYSTEM_PLUGINS,
  getDisabledSystemPlugins,
  setSystemPluginEnabled,
  type SystemPluginMeta,
} from '@/services/system-plugin-catalog'
import { syncSystemPluginSkillsToLocal } from '@/services/system-plugin-skills'
import SettingsPanel from './SettingsPanel'

const PLUGIN_ICONS: Record<string, LucideIcon> = {
  browser: Globe,
  desktopGui: Monitor,
  desktopFiles: FolderOpen,
  wechatGateway: MessageCircle,
  memory: Database,
  schedule: CalendarClock,
  personal: Users,
}

function PluginSwitch({
  enabled,
  onChange,
  label,
}: {
  enabled: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <Switch
      checked={enabled}
      aria-label={label}
      onCheckedChange={onChange}
    />
  )
}

function PluginCard({
  plugin,
  enabled,
  onToggle,
}: {
  plugin: SystemPluginMeta
  enabled: boolean
  onToggle: (next: boolean) => void
}) {
  const Icon = PLUGIN_ICONS[plugin.key] ?? Sparkles
  const visibleTools = plugin.tools.slice(0, 3)

  return (
    <article
      className={`flex min-h-[154px] flex-col rounded-xl border p-3.5 transition-all ${
        enabled
          ? 'border-(--color-border) bg-(--color-surface-raised)/55 hover:border-(--color-accent)/30'
          : 'border-(--color-border)/65 bg-(--color-surface-muted)/20 opacity-70'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
          enabled
            ? 'bg-(--color-accent)/10 text-(--color-accent-text)'
            : 'bg-(--color-surface-muted) text-(--color-text-secondary) opacity-65'
          }`}
        >
          <Icon className="size-4" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h4 className="truncate text-[12px] font-semibold text-(--color-text-primary)">
              {plugin.label}
            </h4>
            <span className="shrink-0 rounded-full border border-(--color-border) px-1.5 py-0.5 text-[8px] text-(--color-text-secondary)">
              系统
            </span>
          </div>
        </div>
        <div className="shrink-0">
          <PluginSwitch
            enabled={enabled}
            label={`${enabled ? '关闭' : '开启'}${plugin.label}`}
            onChange={onToggle}
          />
        </div>
      </div>

      <p className="mt-2.5 line-clamp-3 text-[10px] leading-[1.65] text-(--color-text-secondary)">
        {plugin.description}
      </p>

      <div className="mt-auto flex flex-wrap gap-1 pt-3">
        {visibleTools.map((tool) => (
          <span
            key={tool}
            className="rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 font-mono text-[8.5px] text-(--color-text-secondary)"
          >
            {tool}
          </span>
        ))}
        {plugin.tools.length > visibleTools.length && (
          <span className="px-1 py-0.5 text-[8.5px] text-(--color-text-secondary)">
            +{plugin.tools.length - visibleTools.length}
          </span>
        )}
      </div>
    </article>
  )
}

export default function PluginsPanel() {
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
  const toolCount = SYSTEM_PLUGINS.reduce(
    (total, plugin) => total + plugin.tools.length,
    0,
  )

  const togglePlugin = (key: string, enabled: boolean) => {
    setSystemPluginEnabled(key, enabled)
    setDisabled(getDisabledSystemPlugins())
    void syncSystemPluginSkillsToLocal().then((result) => {
      if (result.error) {
        message.warning(`插件状态已保存，但本地能力同步失败：${result.error}`)
      }
    })
  }

  return (
    <SettingsPanel
      title="插件与能力"
      desc="插件向 Agent 注册工具和系统能力。关闭插件后，其工具会从当前可用工具集中移除。"
    >
      <div className="mb-4 flex items-center gap-2 text-[10px] text-(--color-text-secondary)">
        <span className="rounded-full border border-(--color-border) px-2 py-1">
          {enabledCount}/{SYSTEM_PLUGINS.length} 已启用
        </span>
        <span className="rounded-full border border-(--color-border) px-2 py-1">
          {toolCount} 个工具
        </span>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden">
        {SYSTEM_PLUGIN_CATEGORIES.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setCategory(item.key)}
            className={`shrink-0 rounded-full px-2.5 py-1.5 text-[10px] transition-colors ${
              category === item.key
                ? 'bg-(--color-text-primary) font-semibold text-(--color-bg-primary)'
                : 'text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h3 className="text-[11px] font-semibold">内置能力</h3>
          <span className="text-[9.5px] text-(--color-text-secondary)">
            {visiblePlugins.length} 项
          </span>
        </div>
        {visiblePlugins.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visiblePlugins.map((plugin) => (
              <PluginCard
                key={plugin.key}
                plugin={plugin}
                enabled={!disabled.has(plugin.key)}
                onToggle={(next) => togglePlugin(plugin.key, next)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-(--color-border) px-4 py-8">
            <p className="text-center text-[10.5px] text-(--color-text-secondary)">
              这个分类下还没有插件
            </p>
          </div>
        )}
      </section>

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <div>
            <h3 className="text-[11px] font-semibold">系统 Skill</h3>
            <p className="mt-0.5 text-[9.5px] text-(--color-text-secondary)">
              任务方法和流程指导
            </p>
          </div>
          {!loading && (
            <span className="text-[9.5px] text-(--color-text-secondary)">
              {skills.length} 项
            </span>
          )}
        </div>
        {loading ? (
          <div className="rounded-xl border border-(--color-border) px-4 py-8">
            <div className="flex items-center justify-center gap-2 text-[10.5px] text-(--color-text-secondary)">
              <Loader2 className="size-3.5 animate-spin" />
              正在读取系统 Skill
            </div>
          </div>
        ) : skills.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {skills.map((skill) => (
              <article
                key={skill.id}
                className="flex min-h-[112px] flex-col rounded-xl border border-(--color-border) bg-(--color-surface-raised)/55 p-3.5"
              >
                <div className="flex items-start gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--color-surface-muted) text-(--color-text-secondary)">
                    <Sparkles className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">{skill.name}</p>
                    <span className="mt-1 inline-block rounded-full border border-(--color-border) px-1.5 py-0.5 text-[8px] text-(--color-text-secondary)">
                      builtin
                    </span>
                  </div>
                  <CheckCircle2 className="size-3.5 shrink-0 text-(--color-text-secondary)/60" />
                </div>
                <p className="mt-2.5 line-clamp-3 text-[10px] leading-[1.65] text-(--color-text-secondary)">
                  {skill.description || skill.remark}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-(--color-border) px-4 py-8">
            <p className="text-center text-[10.5px] leading-relaxed text-(--color-text-secondary)">
              当前没有额外的 builtin Skill
              <br />
              插件和工具仍可正常使用
            </p>
          </div>
        )}
      </section>
    </SettingsPanel>
  )
}
