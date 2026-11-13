import { spawn } from 'node:child_process'
import path from 'node:path'
import { shell } from 'electron'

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
    const pid = await openInNotepad(target)
    return { path: target, opened_with: 'notepad.exe', pid }
  }

  const error = await shell.openPath(target)
  if (error) throw new Error(error)
  return { path: target, opened_with: 'system-default' }
}
