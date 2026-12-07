import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 两轮对话之间真正被改过的文件。
 *
 * 脚本类工具（node / python / 终端命令）不会告诉调用方自己写了什么，
 * 所以这里按修改时间扫一遍常见目录，只收 since 之后动过的文件。
 * 有明确的时间窗，不会把「只读」的文件误报成改动。
 */

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.cache',
  '.npm',
  'dist',
  'dist-electron',
  'build',
  'release',
  'AppData',
  'Application Data',
  'Windows',
  'Program Files',
  'Program Files (x86)',
  'ProgramData',
  // 本地记忆库由客户端自己每轮写入（关系快照 + 索引），不是模型改的文件。
  // 不排除的话，「已编辑 N 个文件」会把这两条算到模型头上。
  '0i0-memory',
])

export interface RecentFileChange {
  path: string
  modified_at: string
}

export async function collectRecentChanges(
  roots: string[],
  sinceMs: number,
  limit = 40,
): Promise<RecentFileChange[]> {
  const since = Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs - 1500 : 0
  if (!since) return []

  const found: RecentFileChange[] = []
  // 扫描预算是硬的：脚本跑完就立刻返回，宁可少列几个也不拖住对话。
  const deadline = Date.now() + 500

  async function walk(dir: string, depth: number): Promise<void> {
    if (found.length >= limit || Date.now() > deadline || depth > 4) return
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (found.length >= limit || Date.now() > deadline) return
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        await walk(full, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      try {
        const stat = await fs.stat(full)
        if (stat.mtimeMs >= since) {
          found.push({ path: full, modified_at: stat.mtime.toISOString() })
        }
      } catch {
        // 无权限或文件刚好被删，跳过
      }
    }
  }

  for (const root of roots) {
    if (!root) continue
    await walk(root, 0)
  }
  return found
}
