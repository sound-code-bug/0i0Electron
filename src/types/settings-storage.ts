/**
 * 设置与记忆本地系统文件存储的共享类型。
 * - preload：window.settingsStorage 的实现类型
 * - 渲染层：useSettings / useMemory 的消费类型
 */

/** 存储文件路径状态（供调试/展示） */
export interface SettingsStorageStatus {
  settingsFile: string
  memoriesFile: string
}

/** 写入结果 */
export interface SettingsStorageSaveResult {
  saved: boolean
  path: string
}

/** preload 暴露给渲染进程的 window.settingsStorage API */
export interface SettingsStorageApi {
  /** 读取设置 JSON（不存在返回 null） */
  loadSettings<T = unknown>(): Promise<T | null>
  /** 整体覆写设置 JSON */
  saveSettings(settings: unknown): Promise<SettingsStorageSaveResult>
  /** 读取记忆列表（不存在返回 []） */
  loadMemories<T = unknown>(): Promise<T[]>
  /** 整体覆写记忆列表 */
  saveMemories(memories: unknown[]): Promise<SettingsStorageSaveResult>
  /** 查询存储文件路径 */
  getStatus(): Promise<SettingsStorageStatus>
}
