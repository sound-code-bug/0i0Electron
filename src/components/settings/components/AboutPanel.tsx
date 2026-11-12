import { BookOpen, Info, RefreshCw, ScrollText, ShieldCheck, Star, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import ClickableRow from './ClickableRow'
import { checkUpdateNow, type UpdateCheckOutcome } from '@/components/update'
import type { SettingsPanelProps } from '../useSettings'

/** 构建期注入的版本与打包日期（浏览器预览等无主进程场景的兜底值） */
const BUILD_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
const BUILD_DATE = typeof __APP_BUILD_DATE__ === 'string' ? __APP_BUILD_DATE__ : ''

/** 关于我们面板：应用信息 + 检查更新 + 协议入口 */
export default function AboutPanel({ notify }: SettingsPanelProps) {
  const [appVersion, setAppVersion] = useState(BUILD_VERSION)

  useEffect(() => {
    window.ipcRenderer
      ?.invoke('app:get-version')
      .then((version: string) => {
        if (typeof version === 'string' && version) setAppVersion(version)
      })
      .catch(() => {
        /* 非桌面环境保持构建期版本 */
      })
  }, [])

  const handleCheckUpdate = async () => {
    if (!window.ipcRenderer) {
      notify('更新功能仅在桌面客户端可用')
      return
    }
    const outcome = await checkUpdateNow()
    if (!outcome) return // 已有更新流程在进行中
    const result = outcome as UpdateCheckOutcome
    if (result.error) {
      notify(`检查更新失败：${result.error}`)
      return
    }
    if (result.update) {
      notify(`发现新版本 v${result.newVersion}，正在打开更新窗口`)
      return
    }
    notify(`当前已是最新版本 v${result.version}`)
  }
  const handleOpenDoc = (name: string) => () => notify(`${name}全文即将开放阅读，敬请期待`)

  return (
    <SettingsPanel icon={<Info className="size-5" />} title="关于" desc="应用信息、版本更新与协议条款">
      {/* 应用信息卡 */}
      <div className="mb-5 flex flex-col items-center gap-3 rounded-[10px] border border-(--color-border) bg-(--color-bg-primary) p-5 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-(--color-accent)/10 text-(--color-accent)">
          <Sparkles className="size-7" />
        </span>
        <div>
          <div className="text-base font-semibold text-(--color-text-primary)">AI 剧情对话</div>
          <div className="mt-1 text-[11px] text-(--color-text-secondary)">
            版本 v{appVersion || '—'}
            {BUILD_DATE ? ` · 构建于 ${BUILD_DATE}` : ''}
          </div>
          <div className="mt-2 max-w-60 text-[11px] leading-relaxed text-(--color-text-secondary)">
            沉浸式剧情互动创作平台，让每个人都能轻松创作与体验精彩故事。
          </div>
        </div>
      </div>

      <SettingGroup title="版本与协议">
        <ClickableRow
          icon={<RefreshCw className="size-4" />}
          label="检查更新"
          desc="查看当前版本与可用更新"
          value={`v${appVersion || '—'}`}
          onClick={handleCheckUpdate}
        />
        <ClickableRow
          icon={<BookOpen className="size-4" />}
          label="用户协议"
          desc="使用本应用前请仔细阅读"
          onClick={handleOpenDoc('用户协议')}
        />
        <ClickableRow
          icon={<ShieldCheck className="size-4" />}
          label="隐私政策"
          desc="了解数据收集与保护方式"
          onClick={handleOpenDoc('隐私政策')}
        />
        <ClickableRow
          icon={<ScrollText className="size-4" />}
          label="开源许可"
          desc="查看第三方开源组件许可"
          onClick={handleOpenDoc('开源许可')}
        />
        <ClickableRow
          icon={<Star className="size-4" />}
          label="给应用评分"
          desc="你的评价是我们前进的动力"
          onClick={() => notify('感谢支持！评分入口即将开放，敬请期待')}
        />
      </SettingGroup>
    </SettingsPanel>
  )
}

