import fs from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import {
  desktopWorkspaceRoot,
  modelImageDirectory,
  modelOutputDirectory,
} from './desktop-path-policy'
import { memoryVaultRoot } from './memory-notes'

/**
 * 工作区地图：给模型一张「哪儿放了什么、这些地方是干什么用的」的清单。
 *
 * 静态部分是语义说明，告诉模型每个根目录的职责，实际部分是原有的顶层清单。
 * 每条清单下另挂一行子项，向下看一眼这个目录第一层里有什么。
 * 追加层有独立的时间与字数预算，不影响原清单；绝不递归，也绝不读取文件内容。
 */

const SKIP_NAMES = new Set([
  'node_modules',
  '.git',
  '.cache',
  '.npm',
  'AppData',
  'Application Data',
  'Windows',
  'Program Files',
  'Program Files (x86)',
  'ProgramData',
  '$Recycle.Bin',
  'System Volume Information',
])

const MAX_ENTRIES_PER_ROOT = 24
const MAX_TEXT_CHARS = 4000
const MAX_PREVIEW_ITEMS = 8
const MAX_PREVIEW_NAME_CHARS = 30
const MAX_PREVIEW_CHARS = 1200
const SCAN_TIMEOUT_MS = 800
const DIR_TIMEOUT_MS = 120

interface MapRoot {
  label: string
  purpose: string
  path: string
}

type PreviewNote = 'timeout' | 'error' | 'skipped'

interface ScannedRoot {
  label: string
  path: string
  entries: string[]
  previewLine?: string
  error?: string
}

interface ScanBudget {
  deadline: number
  limit: number
  used: number
  exhausted: boolean
}

type ReadResult =
  | { ok: true; entries: Dirent[] }
  | { ok: false; reason: 'timeout' | 'error'; message?: string }

export interface WorkspaceMap {
  roots: MapRoot[]
  scanned: ScannedRoot[]
  text: string
}

function installRoot(): string {
  const devServer = (process.env.VITE_DEV_SERVER_URL ?? '').trim()
  return devServer ? process.env.APP_ROOT || process.cwd() : path.dirname(app.getPath('exe'))
}

/** 组装带语义的根目录清单；路径解析失败的地方直接略过，不影响其它根。 */
async function buildRoots(): Promise<MapRoot[]> {
  const roots: MapRoot[] = []
  const push = (label: string, purpose: string, value: string | null | undefined) => {
    if (value) roots.push({ label, purpose, path: path.normalize(value) })
  }

  try {
    push(
      '用户主目录',
      '当前 Windows 用户的真实主目录；本机绝对路径从这里开始，不要用显示昵称或“用户名”占位符猜测',
      app.getPath('home'),
    )
    push(
      '用户桌面',
      '当前 Windows 用户的真实桌面目录；用户说“桌面上的文件”时从这里找',
      app.getPath('desktop'),
    )
  } catch {
    // 拿不到系统目录时继续列其余根目录
  }
  push('安装目录', '程序本体与可写产物根目录；file/、images/、soul/、skill/ 都在这里', installRoot())
  push('模型产出', '模型写文件的位置，按日期分目录；回头找自己生成过的文件先来这里', modelOutputDirectory(installRoot()))
  push('图片产出', '模型生成图片的位置，按日期分目录', modelImageDirectory(installRoot()))
  push('技能目录', '本机安装的 Skill（含 SKILL.md），load_skill 读取的就是这里', path.join(installRoot(), 'skill'))
  push('工作区技能', '桌面工具可写的 0i0-skills 技能工作区', path.join(await desktopWorkspaceRoot(), '0i0-skills'))
  push('记忆库', '本地 Markdown 记忆笔记，read_local_memory 从这里读', memoryVaultRoot())

  try {
    push('0i0 工作区根', '桌面文件工具的默认工作区，用户没给路径时先来这里看', await desktopWorkspaceRoot())
  } catch {
    // 没配工作区根也不影响其它根
  }
  return roots
}

/** 目录读取可能挂在慢盘上，超时就当这一层读不到，别让整张地图陪着等。 */
async function readDirOnce(dir: string, timeoutMs: number): Promise<ReadResult> {
  if (timeoutMs <= 0) return { ok: false, reason: 'timeout' }
  let timer: NodeJS.Timeout | undefined
  try {
    const entries = await Promise.race([
      fs.readdir(dir, { withFileTypes: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
      }),
    ])
    return { ok: true, entries }
  } catch (error) {
    if (error instanceof Error && error.message === 'timeout') return { ok: false, reason: 'timeout' }
    return { ok: false, reason: 'error', message: error instanceof Error ? error.message : String(error) }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function remainingMs(budget: ScanBudget): number {
  return budget.deadline - Date.now()
}

function truncateName(name: string): string {
  const chars = Array.from(name)
  if (chars.length <= MAX_PREVIEW_NAME_CHARS) return name
  return `${chars.slice(0, MAX_PREVIEW_NAME_CHARS - 1).join('')}…`
}

/** 子项只读一层；不读文件内容，也不跟随符号链接。 */
function renderPreviewItems(entries: Dirent[]): string[] {
  const items: string[] = []
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  for (const entry of sorted) {
    if (entry.isSymbolicLink()) continue
    if (items.length >= MAX_PREVIEW_ITEMS) break
    const suffix = entry.isDirectory() ? '/' : ''
    items.push(`${truncateName(entry.name)}${suffix}`)
  }
  return items
}

function previewNoteText(note: PreviewNote): string {
  if (note === 'timeout') return '（读取超时，已跳过）'
  if (note === 'error') return '（读取失败，已跳过）'
  return '（整轮扫描超时，未读取）'
}

/** 子项行按目录顺序占预算；超了就整行不写，前面已写的不回退。 */
function buildPreviewLine(line: string, budget: ScanBudget): string | undefined {
  if (budget.exhausted) return undefined
  const cost = Array.from(line).length
  if (budget.used + cost > budget.limit) {
    budget.exhausted = true
    return undefined
  }
  budget.used += cost
  return line
}

/** 原清单的顶层扫描保持原行为：跳过系统与依赖目录，最多 24 项。 */
async function scanTopLevel(root: MapRoot): Promise<ScannedRoot> {
  const scanned: ScannedRoot = { label: root.label, path: root.path, entries: [] }
  try {
    const entries = await fs.readdir(root.path, { withFileTypes: true })
    for (const entry of entries) {
      if (scanned.entries.length >= MAX_ENTRIES_PER_ROOT) break
      if (SKIP_NAMES.has(entry.name) || entry.name.startsWith('.')) continue
      scanned.entries.push(entry.isDirectory() ? `${entry.name}/` : entry.name)
    }
  } catch (error) {
    scanned.error = error instanceof Error ? error.message : String(error)
  }
  return scanned
}

/** 子项扫描与原清单独立：只读这个目录第一层，不套用清单输出过滤。 */
async function scanPreviewLine(root: MapRoot, timeline: ScanBudget, charBudget: ScanBudget): Promise<string | undefined> {
  if (timeline.exhausted || remainingMs(timeline) <= 0) {
    timeline.exhausted = true
    return buildPreviewLine(`子项：${previewNoteText('skipped')}`, charBudget)
  }
  const result = await readDirOnce(root.path, Math.min(DIR_TIMEOUT_MS, remainingMs(timeline)))
  if (!result.ok) {
    if (remainingMs(timeline) <= 0) timeline.exhausted = true
    return buildPreviewLine(`子项：${previewNoteText(result.reason)}`, charBudget)
  }
  const items = renderPreviewItems(result.entries)
  return buildPreviewLine(`子项：${items.length ? items.join('、') : '空'}`, charBudget)
}

/** 生成可注入 system prompt 的纯文本地图。 */
function renderText(roots: MapRoot[], scanned: ScannedRoot[]): string {
  const lines: string[] = ['<workspace_map>', '下面是本机工作区地图，查找文件时先照这张地图定位，再用工具读取，不要凭空猜路径。']
  lines.push('【这些位置是干什么用的】')
  for (const root of roots) {
    lines.push(`- ${root.label} ${root.path}：${root.purpose}`)
  }
  lines.push('【现在这些位置里有什么（仅顶层）】')
  for (const item of scanned) {
    if (item.error) {
      lines.push(`- ${item.label} (${item.path})：当前读不到（${item.error}）`)
      if (item.previewLine !== undefined) lines.push(item.previewLine)
      continue
    }
    lines.push(`- ${item.label} (${item.path})：${item.entries.length ? item.entries.join('、') : '（空目录）'}`)
    if (item.previewLine !== undefined) lines.push(item.previewLine)
  }
  lines.push('只列了顶层，更深层内容用 desktop_list_dir / desktop_search_files 继续查。')
  lines.push('</workspace_map>')
  return Array.from(lines.join('\n')).slice(0, MAX_TEXT_CHARS).join('')
}

/** 主进程调用：生成完整地图对象。 */
export async function buildWorkspaceMap(): Promise<WorkspaceMap> {
  const roots = await buildRoots()
  const scanned: ScannedRoot[] = []
  for (const root of roots) scanned.push(await scanTopLevel(root))
  const timeline: ScanBudget = {
    deadline: Date.now() + SCAN_TIMEOUT_MS,
    limit: 0,
    used: 0,
    exhausted: false,
  }
  const charBudget: ScanBudget = {
    deadline: Infinity,
    limit: MAX_PREVIEW_CHARS,
    used: 0,
    exhausted: false,
  }
  for (let index = 0; index < roots.length; index++) {
    scanned[index].previewLine = await scanPreviewLine(roots[index], timeline, charBudget)
  }
  return { roots, scanned, text: renderText(roots, scanned) }
}

