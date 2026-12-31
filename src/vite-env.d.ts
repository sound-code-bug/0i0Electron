/// <reference types="vite/client" />
/// <reference types="vite-plugin-pages/client-react" />

import type { SettingsStorageApi } from './types/settings-storage'
import type { WindowActionsApi } from './types/window-actions'
import type { WechatGatewayApi } from './types/wechat-gateway'
import type { DesktopToolsApi, FileToolsApi, WebToolsApi, TerminalToolsApi } from './types/desktop-tools'
import type { BrowserViewApi } from './types/browser-view'
import type { CacheToolsApi } from './types/cache-tools'
import type { SkillToolsApi } from './types/skill-tools'
import type { MemoryNotesApi } from './types/memory-notes'
import type { ExternalBrowserApi } from './types/external-browser'
import type { DataExportApi } from './types/data-export'
import type { TaskRunnerApi } from './types/task-runner'
import type { SoulToolsApi } from './types/soul-tools'
import type { DesktopControlApi } from './types/desktop-control'
import type { ModelProviderApi } from './types/model-provider'
import type { ModelKeysApi } from './types/model-keys'
import type { AuthTokensApi } from './types/auth-tokens'
import type { ClipboardImageApi } from './types/clipboard-image'
import type { AppSettingsApi } from './types/app-settings'

declare global {
  /** 构建时注入的应用版本（取自 package.json，见 vite.config.ts 的 define） */
  const __APP_VERSION__: string
  /** 构建时注入的打包日期（YYYY-MM-DD） */
  const __APP_BUILD_DATE__: string

interface ImportMetaEnv {
  readonly VITE_WS_URL?: string
    /** 接口基础地址（不同环境通过 .env.development / .env.production 切换） */
    readonly VITE_API_BASE_URL?: string
    /** 附件/图片服务域名（桌面端生产环境必填，Web 同源部署可留空走相对路径） */
    readonly VITE_ATTACH_BASE_URL?: string
    /** 更新检查接口基地址（缺省时开发走本机 haokaApi、生产取自 VITE_API_BASE_URL） */
    readonly VITE_UPDATE_API_BASE?: string
    /** 更新安装包下载域名（缺省时开发走本机 haokaApi、生产取自 VITE_ATTACH_BASE_URL） */
    readonly VITE_UPDATE_ATTACH_BASE?: string
    /** 请求超时时间（毫秒），默认 15000 */
    readonly VITE_REQUEST_TIMEOUT?: string
    /** Google OAuth Client ID（缺省时使用登录页内置配置） */
    readonly VITE_GOOGLE_CLIENT_ID?: string
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }

  interface Window {
    // expose in the `electron/preload/index.ts`
    ipcRenderer: import('electron').IpcRenderer
    /**
     * 桌面端消息通知 API（由 preload 暴露；浏览器环境不存在，需先判空）
     */
    notify?: {
      isSupported(): Promise<boolean>
      show(payload: unknown): Promise<import('@/types/notification').NotifyResult>
      incoming(raw: unknown): void
      setUnreadCount(count: number): void
      onClicked(cb: (payload: import('@/types/notification').NotifyPayload) => void): () => void
    }
    /**
     * 设置与记忆本地文件存储 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 存储真实系统文件（userData 目录 JSON），非浏览器 localStorage。
     */
    settingsStorage?: SettingsStorageApi
    /**
     * 窗口动作 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 顶部菜单栏的「编辑」「视图」分类通过它调用原生 webContents 能力。
     */
    windowActions?: WindowActionsApi
    /**
     * 桌面本地工具 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 聊天 AI 通过 Function Calling 调用，直接读写桌面文件。
     */
    desktopTools?: DesktopToolsApi
    /**
     * 桌面控制（Computer Use）API（由 preload 暴露）。
     * 授权后在主进程显示「0i0 正在操作电脑」，再调用 observe/act。
     */
    desktopControl?: DesktopControlApi
    /**
     * 文件工具 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 用于把拖拽/上传的 File 对象转换成本机绝对路径。
     */
    fileTools?: FileToolsApi
    /**
     * 联网研究工具 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 提供 web_search / web_fetch，让 AI 能自主搜索与阅读网页。
     */
    webTools?: WebToolsApi
    /**
     * 终端工具 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 提供 terminal_exec，让 AI 能在本机执行 shell 命令。
     */
    terminalTools?: TerminalToolsApi
    /**
     * 数据库导出落盘 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 模型导出的数据写入安装目录 file/YYYYMMDD/；用户主动下载写入系统下载目录。
     */
    dataExport?: DataExportApi
    /** 本地 SOUL.md 读写（由 preload 暴露；只影响本机，不写服务器） */
    soulTools?: SoulToolsApi
    /**
     * 本地通用脚本执行 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * agent 用它在本机跑 node/php/python/powershell 完成任务。
     */
    taskRunner?: TaskRunnerApi
    /** 新建 Skill 的本地文件同步 API */
    skillTools?: SkillToolsApi
    /** 本地记忆笔记（Obsidian / Basic Memory 兼容的 Markdown） */
    memoryNotes?: MemoryNotesApi
    /**
     * 浏览器视图 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 侧边栏浏览器弹窗模式：openPopup / closePopup / evalJs。
     */
    browserView?: BrowserViewApi
    /** AI 专用桌面 Edge 浏览器（CDP） */
    externalBrowser?: ExternalBrowserApi
    /** 客户端缓存清理 API（仅 Electron 环境可用） */
    cacheTools?: CacheToolsApi
    /** 自建供应商连通性探测（仅 Electron 环境可用） */
    modelProvider?: ModelProviderApi
    /** 自建模型 Key 的本机加密存储（仅 Electron 环境可用） */
    modelKeys?: ModelKeysApi
    /** 登录令牌的本机加密存储（仅 Electron 环境可用；Web 环境令牌只存内存） */
    authTokens?: AuthTokensApi
    /**
     * 微信 ClawBot 网关 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 绑定/收发消息/长轮询，对接微信官方 iLink Bot 协议（ilinkai.weixin.qq.com）。
     */
    wechatGateway?: WechatGatewayApi
    /** 复制图片到系统剪贴板 API（由 preload 暴露；浏览器环境不存在，需先判空） */
    clipboardImage?: ClipboardImageApi
    /**
     * 设置补全 API（由 preload 暴露；浏览器环境不存在，需先判空）。
     * 开机自启 / 缓存大小 / 打开数据目录 / 托盘开关与隐藏 / 关闭行为推送。
     */
    appSettings?: AppSettingsApi
  }
}

export {}

