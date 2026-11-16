import fs from 'node:fs/promises'
import path from 'node:path'
import { matchedSensitiveReadRoot } from './desktop-path-policy'

const SKIPPED_DIRECTORIES = new Set([
  '$recycle.bin',
  '.cache',
  '.git',
  '.svn',
  'node_modules',
  'program files',
  'program files (x86)',
  'programdata',
  'system volume information',
  'windows',
])

export interface DesktopFileSearchOptions {
  roots: string[]
  query: string
  extensions?: string[]
  maxResults?: number
  maxDepth?: number
  maxVisitedDirectories?: number
}

export interface DesktopFileSearchResult {
  name: string
  path: string
  extension: string
  size: number
  modifiedAt: string
}

export interface DesktopFileSearchResponse {
  files: DesktopFileSearchResult[]
  visitedDirectories: number
  truncated: boolean
}

export async function searchDesktopFiles(
  options: DesktopFileSearchOptions,
): Promise<DesktopFileSearchResponse> {
  const terms = options.query
    .toLocaleLowerCase()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)
  if (terms.length === 0) {
    throw new Error('搜索关键词不能为空')
  }

  const extensions = new Set(
    (options.extensions ?? [])
      .map((extension) => extension.trim().toLowerCase())
      .filter(Boolean)
      .map((extension) =>
        extension.startsWith('.') ? extension : `.${extension}`,
      ),
  )
  const maxResults = Math.min(200, Math.max(1, options.maxResults ?? 80))
  const maxDepth = Math.min(12, Math.max(1, options.maxDepth ?? 7))
  const maxVisitedDirectories = Math.min(
    10_000,
    Math.max(100, options.maxVisitedDirectories ?? 2_500),
  )

  const files: DesktopFileSearchResult[] = []
  let visitedDirectories = 0
  let truncated = false

  const visit = async (directory: string, depth: number): Promise<void> => {
    if (
      truncated ||
      files.length >= maxResults ||
      visitedDirectories >= maxVisitedDirectories
    ) {
      truncated = true
      return
    }
    visitedDirectories += 1

    let entries
    try {
      entries = await fs.readdir(directory, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const target = path.join(directory, entry.name)
      // 凭据/浏览器配置目录不参与搜索，避免把私钥路径暴露给模型
      if (matchedSensitiveReadRoot(target)) continue
      if (entry.isDirectory()) {
        if (
          depth < maxDepth &&
          !SKIPPED_DIRECTORIES.has(entry.name.toLowerCase())
        ) {
          await visit(target, depth + 1)
        }
        continue
      }
      if (!entry.isFile()) continue

      const extension = path.extname(entry.name).toLowerCase()
      if (extensions.size > 0 && !extensions.has(extension)) continue
      const haystack = `${entry.name} ${path.relative(directory, target)}`
        .toLocaleLowerCase()
      if (!terms.every((term) => haystack.includes(term))) continue

      try {
        const stat = await fs.stat(target)
        files.push({
          name: entry.name,
          path: target,
          extension,
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        })
      } catch {
        // A file may disappear while scanning.
      }
      if (files.length >= maxResults) {
        truncated = true
        return
      }
    }
  }

  for (const root of Array.from(new Set(options.roots))) {
    await visit(path.resolve(root), 0)
    if (truncated) break
  }

  files.sort(
    (left, right) =>
      Date.parse(right.modifiedAt) - Date.parse(left.modifiedAt),
  )
  return { files, visitedDirectories, truncated }
}
