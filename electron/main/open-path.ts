import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'

// 诊断用：记录每次真正交给系统外壳打开的路径，便于定位「选取应用」弹窗来源。
function logOpen(via: string, target: string): void {
  try {
    const line = `${new Date().toISOString()} via=${via} ext=${path
      .extname(target)
      .toLowerCase()} target=${target}\n`
    appendFileSync(path.join(app.getPath('userData'), 'open-path.log'), line)
  } catch {
    // 诊断日志写失败不影响打开流程
  }
}

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.log',
  '.csv',
  '.tsv',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.ini',
])

export interface OpenedDesktopPath {
  path: string
  opened_with: string
  pid?: number
}

async function openInNotepad(target: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const child = spawn('notepad.exe', [target], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    })
    child.once('spawn', () => {
      const pid = child.pid
      child.unref()
      resolve(pid)
    })
    child.once('error', reject)
  })
}

/**
 * shell.openPath can resolve successfully after merely showing Windows'
 * "choose an app" dialog. Use Notepad for plain text so the requested file is
 * actually visible, then delegate other file types to the system association.
 */
export async function openDesktopTarget(
  target: string,
): Promise<OpenedDesktopPath> {
  if (TEXT_EXTENSIONS.has(path.extname(target).toLowerCase())) {
    logOpen('notepad', target)
    const pid = await openInNotepad(target)
    return { path: target, opened_with: 'notepad.exe', pid }
  }

  logOpen('shell.openPath', target)
  const error = await shell.openPath(target)
  if (error) throw new Error(error)
  return { path: target, opened_with: 'system-default' }
}
