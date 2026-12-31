import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Eye,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  TriangleAlert,
} from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  getConversations,
  updateConversationVirtualLife,
  type Conversation,
} from '@/services/api/client-chat'
import {
  getGlobalComputerAwareness,
  listVirtualLifeComputerAwarenessConversationIds,
  setGlobalComputerAwareness,
  useVirtualLifeComputerAwarenessRevision,
} from '@/services/virtual-life-computer-awareness'
import {
  setPrivateImagePolicy,
  useCanSendPrivateImages,
} from '@/services/private-image-policy'
import {
  TERMINAL_APPROVAL_MODE_OPTIONS,
  setTerminalApprovalMode,
  useTerminalApprovalMode,
  type TerminalApprovalMode,
} from '@/services/terminal-approval-mode'
import { useAuthStore } from '@/stores/authStore'
import type { SettingsPanelProps } from '../useSettings'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import SettingsPanel from './SettingsPanel'

/**
 * 「电脑使用」页：终端审批 / 本机画面 / 虚拟生命 / 电脑访问 / 管理员模式，
 * 全部全局统一，不按角色。虚拟生命后端按角色存，这里批量写全部已有角色。
 */

const TERMINAL_DESC: Record<TerminalApprovalMode, string> = {
  manual: '每条终端命令执行前都由你确认',
  auto: '低风险命令自动放行，高风险仍会询问',
  full: '全部单项权限实际全开，不再逐项询问；切回后恢复单项设置',
}
/** 管理员模式（UAC 提权）状态：只在「电脑使用」页展示，通用页不再重复。 */
interface AdminStatus {
  loading: boolean
  supported: boolean
  elevated: boolean
}

/**
 * 管理员模式行：查询当前进程是否已提权；未提权时确认后请求 UAC
 * 并以管理员身份重启（主进程 admin:status / admin:elevate）。
 * 与「权限」页的「系统管理」单项权限是两回事：这里是进程级提权，
 * 那里是能不能调用系统级工具。
 */
function AdminModeRow({ notify }: { notify: SettingsPanelProps['notify'] }) {
  const confirmDialog = useConfirm()
  const [adminStatus, setAdminStatus] = useState<AdminStatus>({
    loading: true,
    supported: false,
    elevated: false,
  })
  const [elevating, setElevating] = useState(false)

  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc) {
      setAdminStatus({ loading: false, supported: false, elevated: false })
      return
    }
    let alive = true
    ipc
      .invoke('admin:status')
      .then((result: { supported?: boolean; elevated?: boolean } | null) => {
        if (!alive) return
        setAdminStatus({
          loading: false,
          supported: Boolean(result?.supported),
          elevated: Boolean(result?.elevated),
        })
      })
      .catch(() => {
        if (alive) setAdminStatus({ loading: false, supported: false, elevated: false })
      })
    return () => {
      alive = false
    }
  }, [])

  /** 点击「开启」：确认后请求 UAC 并以管理员身份重启 */
  const handleEnableAdmin = async () => {
    if (elevating || adminStatus.elevated) return
    if (!window.ipcRenderer) {
      notify('管理员模式仅在桌面客户端可用')
      return
    }
    const ok = await confirmDialog.confirm({
      title: '开启管理员模式',
      description:
        '0i0 会请求管理员权限并重启。开启后终端命令、文件读写、注册表、系统服务等操作不再逐次弹出 UAC。是否继续？',
      status: 'warning',
      confirmText: '开启并重启',
      cancelText: '取消',
    })
    if (!ok) return

    setElevating(true)
    try {
      const result = (await window.ipcRenderer.invoke('admin:elevate')) as
        | { ok?: boolean; error?: string }
        | null
      if (result?.ok) {
        notify('正在以管理员身份重启…')
      } else {
        notify(result?.error || '开启管理员模式失败', 'error')
        setElevating(false)
      }
    } catch {
      notify('开启管理员模式失败，请稍后重试', 'error')
      setElevating(false)
    }
  }

  const adminDesc = adminStatus.loading
    ? '正在检查当前权限…'
    : !adminStatus.supported
      ? '仅 Windows 桌面客户端支持'
      : adminStatus.elevated
        ? '已拥有管理员权限，系统级操作不再逐次确认'
        : '以管理员身份重启后，系统级操作不再逐次弹 UAC'

  return (
    <>
      {confirmDialog.dialog}
      <SettingRow
        icon={<ShieldCheck className="size-3.5" aria-hidden="true" />}
        label="管理员模式"
        desc={adminDesc}
      >
        {adminStatus.elevated ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-(--color-accent)/30 bg-(--color-accent)/10 px-2.5 py-1 text-[11px] text-(--color-accent-text)">
            <ShieldCheck className="size-3" />
            已开启
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void handleEnableAdmin()}
            disabled={elevating || adminStatus.loading || !adminStatus.supported}
            className="settings-btn settings-btn-accent"
          >
            {elevating ? '正在请求…' : '开启'}
          </button>
        )}
      </SettingRow>
    </>
  )
}


export default function ComputerPanel({ notify }: SettingsPanelProps) {
  const confirmDialog = useConfirm()
  const user = useAuthStore((state) => state.user)
  const terminalMode = useTerminalApprovalMode()
  const canSendPrivateImages = useCanSendPrivateImages()
  useVirtualLifeComputerAwarenessRevision()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [virtualLifeBusy, setVirtualLifeBusy] = useState(false)

  const load = useCallback(async () => {
    if (!user) {
      setConversations([])
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const result = await getConversations(1, 200)
      setConversations(result.data?.list ?? [])
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '会话列表加载失败')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
  }, [load])

  /** 已有角色（按 agent 去重），虚拟生命批量写以此为准 */
  const agentConversations = useMemo(() => {
    const byAgent = new Map<number, Conversation>()
    for (const item of conversations) {
      if (item.agent_id && !byAgent.has(item.agent_id)) {
        byAgent.set(item.agent_id, item)
      }
    }
    return [...byAgent.values()]
  }, [conversations])

  const virtualLifeOnCount = agentConversations.filter(
    (item) => item.virtual_life_enabled !== false,
  ).length
  const virtualLifeAllOn =
    agentConversations.length > 0 &&
    virtualLifeOnCount === agentConversations.length
  const virtualLifeMixed =
    virtualLifeOnCount > 0 && virtualLifeOnCount < agentConversations.length

  const computerGlobal = getGlobalComputerAwareness()
  const computerLegacyOn =
    listVirtualLifeComputerAwarenessConversationIds().length > 0
  const computerOn = computerGlobal ?? computerLegacyOn

  const handleTerminalMode = async (mode: TerminalApprovalMode) => {
    if (mode === terminalMode) return
    if (mode === 'full') {
      const ok = await confirmDialog.confirm({
        title: '切换到最大权限？',
        description:
          '最大权限下全部单项权限实际全开，终端命令不再逐项询问。单项开关本身不会被改写，切回其他档位即恢复。',
        confirmText: '切换到最大权限',
        status: 'warning',
      })
      if (!ok) return
    }
    setTerminalApprovalMode(mode)
  }

  const handleVirtualLife = async (enabled: boolean) => {
    if (agentConversations.length === 0 || virtualLifeBusy) return
    setVirtualLifeBusy(true)
    try {
      const results = await Promise.allSettled(
        agentConversations.map((item) =>
          updateConversationVirtualLife(item.uuid, enabled),
        ),
      )
      const failed = results.filter((r) => r.status === 'rejected').length
      setConversations((prev) =>
        prev.map((item) => ({ ...item, virtual_life_enabled: enabled })),
      )
      if (!enabled) setGlobalComputerAwareness(false)
      if (failed > 0) {
        notify(`虚拟生命已${enabled ? '开启' : '关闭'}，${failed} 个角色写入失败，可刷新后重试`, 'error')
        void load()
      } else {
        notify(`虚拟生命已对全部 ${agentConversations.length} 个角色${enabled ? '开启' : '关闭'}`)
      }
    } finally {
      setVirtualLifeBusy(false)
    }
  }

  return (
    <SettingsPanel
      title="电脑使用"
      desc="终端、本机画面与电脑访问，全部角色共用同一套设置"
      actions={
        <button
          type="button"
          onClick={() => void load()}
          className="settings-btn-text inline-flex items-center gap-1.5"
        >
          <RefreshCw
            className={`size-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          刷新
        </button>
      }
    >
      <>
        {confirmDialog.dialog}
        <SettingGroup title="终端审批">
            {TERMINAL_APPROVAL_MODE_OPTIONS.map((option) => {
              const selected = option.value === terminalMode
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => void handleTerminalMode(option.value)}
                  className="settings-row flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-(--settings-hover)"
                >
                  <span className="flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                    <Terminal className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[14px] font-medium text-(--color-text-primary)">
                      {option.label}
                      {option.value === 'full' ? (
                        <TriangleAlert
                          className="size-3.5 text-amber-500"
                          aria-hidden="true"
                        />
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-[18px] text-(--color-text-secondary)">
                      {TERMINAL_DESC[option.value]}
                    </span>
                  </span>
                  {selected ? (
                    <Check
                      className="size-4 shrink-0 text-(--color-text-primary)"
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="size-4 shrink-0" aria-hidden="true" />
                  )}
                </button>
              )
            })}
        </SettingGroup>

        <SettingGroup title="本机画面">
          <SettingRow
            icon={<Eye className="size-[18px]" />}
            label="允许查看本机画面"
            desc="允许把截图、私人图片等本机画面发给模型"
          >
            <Switch
              checked={canSendPrivateImages}
              onCheckedChange={(enabled) => setPrivateImagePolicy(enabled)}
              aria-label="允许查看本机画面"
            />
          </SettingRow>
        </SettingGroup>

        <SettingGroup title="虚拟生命与电脑访问">
            <div className="settings-row flex items-center justify-between gap-4 px-5 py-3.5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                  <Sparkles className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-(--color-text-primary)">
                    虚拟生命
                  </div>
                  <div className="mt-0.5 text-[12px] leading-[18px] text-(--color-text-secondary)">
                    {!user
                      ? '登录后可统一开关全部角色的虚拟生命'
                      : agentConversations.length === 0
                        ? '暂无已有角色，开始对话后可在此统一开关'
                        : virtualLifeMixed
                          ? `当前 ${virtualLifeOnCount}/${agentConversations.length} 个角色开启，拨动将统一全部角色`
                          : `对全部 ${agentConversations.length} 个角色生效，她们会主动发消息与动态`}
                  </div>
                </div>
              </div>
              <Switch
                checked={virtualLifeAllOn}
                disabled={
                  !user || agentConversations.length === 0 || virtualLifeBusy
                }
                onCheckedChange={(enabled) => void handleVirtualLife(enabled)}
                aria-label="虚拟生命（全部角色）"
              />
            </div>
            <div className="settings-row flex items-center justify-between gap-4 px-5 py-3.5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
                  <Laptop className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-(--color-text-primary)">
                    允许访问电脑
                  </div>
                  <div className="mt-0.5 text-[12px] leading-[18px] text-(--color-text-secondary)">
                    全局开关，对所有会话生效；开启后单项权限实际全开
                  </div>
                </div>
              </div>
              <Switch
                checked={computerOn}
                onCheckedChange={(enabled) =>
                  setGlobalComputerAwareness(enabled)
                }
                aria-label="允许访问电脑（全局）"
              />
            </div>
          {loadError ? (
            <p className="mt-2 px-1 text-[12px] text-red-500">{loadError}</p>
          ) : null}
        </SettingGroup>

        <SettingGroup title="管理员模式">
            <AdminModeRow notify={notify} />
        </SettingGroup>
      </>
    </SettingsPanel>
  )
}
