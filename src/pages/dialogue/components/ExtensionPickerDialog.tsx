import { useEffect, useState } from 'react'
import { Check, Loader2, Puzzle, Wrench, X } from 'lucide-react'
import { message } from '@/components/ui/message'
import {
  getInstalledClientTools,
  getMySkills,
  installClientTool,
  uninstallClientTool,
} from '@/services/api/client-characters'

interface Props {
  open: boolean
  onClose: () => void
  /** 本轮已选的技能 id（会随消息发给后端，指定要加载的技能） */
  selectedSkillIds: number[]
  onChange: (skillIds: number[]) => void
}

interface Row {
  id: number
  name: string
  kind: 'skill' | 'tool'
  enabled: boolean
}

/**
 * 输入框里的「扩展」选择器：已安装的扩展，点哪一行就切换哪一行，支持多选。
 *
 * - 技能：勾选后随消息以 skill_ids 提交，本轮加载该 Skill；可多选
 * - 工具：点击切换启用 / 停用（调后端 install / uninstall），启用后本轮自动生效
 */
export default function ExtensionPickerDialog({
  open,
  onClose,
  selectedSkillIds,
  onChange,
}: Props) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    void Promise.all([
      getMySkills().catch(() => null),
      getInstalledClientTools().catch(() => null),
    ])
      .then(([skillResponse, toolResponse]) => {
        if (cancelled) return
        const skills: Row[] = (skillResponse?.data?.data ?? [])
          .filter((item) => item.is_enabled)
          .map((item) => ({
            id: Number(item.skill_id),
            name: item.name || `技能 ${item.skill_id}`,
            kind: 'skill',
            enabled: true,
          }))
        const tools: Row[] = (toolResponse?.data?.data ?? []).map((item) => ({
          id: Number(item.tool_id),
          name: item.name || `工具 ${item.tool_id}`,
          kind: 'tool',
          enabled: Boolean(item.is_enabled),
        }))
        setRows([...skills, ...tools])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const skills = rows.filter((row) => row.kind === 'skill')
  const tools = rows.filter((row) => row.kind === 'tool')

  const toggleSkill = (id: number) => {
    onChange(
      selectedSkillIds.includes(id)
        ? selectedSkillIds.filter((item) => item !== id)
        : [...selectedSkillIds, id],
    )
  }

  /** 工具：点一下切换启用 / 停用（真实调用后端，影响本轮能不能用） */
  const toggleTool = async (row: Row) => {
    if (busyId === row.id) return
    const enable = !row.enabled
    setBusyId(row.id)
    try {
      const response = enable
        ? await installClientTool(row.id)
        : await uninstallClientTool(row.id)
      if (response.status !== 200) {
        throw new Error(response.info || '操作失败')
      }
      setRows((current) =>
        current.map((item) =>
          item.kind === 'tool' && item.id === row.id
            ? { ...item, enabled: enable }
            : item,
        ),
      )
      message.success(enable ? '扩展已启用' : '扩展已停用')
    } catch (error) {
      message.error(error instanceof Error ? error.message : '操作失败')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="选择扩展"
        onClick={(event) => event.stopPropagation()}
        className="animate-page-enter flex max-h-[70vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-panel) shadow-[0_24px_70px_-20px_rgba(0,0,0,0.45)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-(--dlg-border) px-4 py-3">
          <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-(--dlg-text)">
            <Puzzle className="size-4 text-(--color-accent)" />
            选择扩展
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭扩展选择"
            className="grid size-7 cursor-pointer place-items-center rounded-md text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="flex h-32 items-center justify-center text-(--dlg-text-muted)">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex h-32 flex-col items-center justify-center gap-1.5 text-[12px] text-(--dlg-text-muted)">
              <Puzzle className="size-5" />
              还没有安装任何扩展
            </div>
          ) : (
            <div className="space-y-3">
              {skills.length > 0 && (
                <div>
                  <div className="mb-1.5 px-1 text-[10.5px] font-medium tracking-wide text-(--dlg-text-muted)">
                    技能（勾选后本轮加载，可多选）
                  </div>
                  <div className="space-y-1">
                    {skills.map((row) => {
                      const checked = selectedSkillIds.includes(row.id)
                      return (
                        <button
                          key={`skill-${row.id}`}
                          type="button"
                          onClick={() => toggleSkill(row.id)}
                          aria-pressed={checked}
                          className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                            checked
                              ? 'border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)'
                              : 'border-(--dlg-border) text-(--dlg-text) hover:bg-(--dlg-hover)'
                          }`}
                        >
                          <span
                            className={`grid size-3.5 shrink-0 place-items-center rounded border ${
                              checked
                                ? 'border-(--color-accent) bg-(--color-accent) text-white'
                                : 'border-(--dlg-border)'
                            }`}
                            aria-hidden="true"
                          >
                            {checked && <Check className="size-2.5" strokeWidth={3} />}
                          </span>
                          <Wrench className="size-3.5 shrink-0 opacity-60" />
                          <span className="truncate">{row.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {tools.length > 0 && (
                <div>
                  <div className="mb-1.5 px-1 text-[10.5px] font-medium tracking-wide text-(--dlg-text-muted)">
                    工具（点击启用 / 停用）
                  </div>
                  <div className="space-y-1">
                    {tools.map((row) => (
                      <button
                        key={`tool-${row.id}`}
                        type="button"
                        onClick={() => void toggleTool(row)}
                        disabled={busyId === row.id}
                        aria-pressed={row.enabled}
                        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition-colors disabled:opacity-60 ${
                          row.enabled
                            ? 'border-(--color-accent)/40 bg-(--color-accent)/10 text-(--color-accent-text)'
                            : 'border-(--dlg-border) text-(--dlg-text-muted) hover:bg-(--dlg-hover)'
                        }`}
                      >
                        <span
                          className={`grid size-3.5 shrink-0 place-items-center rounded border ${
                            row.enabled
                              ? 'border-(--color-accent) bg-(--color-accent) text-white'
                              : 'border-(--dlg-border)'
                          }`}
                          aria-hidden="true"
                        >
                          {row.enabled && (
                            <Check className="size-2.5" strokeWidth={3} />
                          )}
                        </span>
                        <Puzzle className="size-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{row.name}</span>
                        {busyId === row.id && (
                          <Loader2 className="ml-auto size-3.5 shrink-0 animate-spin" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-(--dlg-border) px-4 py-2.5">
          <span className="text-[11px] text-(--dlg-text-muted)">
            {selectedSkillIds.length > 0
              ? `已选 ${selectedSkillIds.length} 个技能`
              : '不选则由模型自动匹配技能'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 cursor-pointer rounded-lg bg-(--color-accent-strong) px-3 text-[11.5px] font-medium text-(--color-accent-fg) transition-opacity hover:opacity-90"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
