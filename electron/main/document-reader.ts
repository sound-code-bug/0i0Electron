import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const MAX_TEXT_BYTES = 12 * 1024 * 1024
const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.csv',
  '.tsv',
  '.log',
  '.html',
  '.htm',
  '.xml',
  '.yaml',
  '.yml',
  '.toml',
  '.properties',
  '.lock',
  '.css',
  '.scss',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.java',
  '.go',
  '.rs',
  '.php',
  '.sql',
  '.ini',
  '.conf',
  '.sh',
  '.bash',
  '.zsh',
  '.ps1',
  '.bat',
  '.cmd',
])
const TEXT_FILENAMES = new Set([
  '.env',
  '.gitignore',
  '.gitattributes',
  '.npmrc',
  '.editorconfig',
  'dockerfile',
  'makefile',
])

export interface LocalDocumentContent {
  content: string
  format: string
}

export async function readLocalDocument(
  filePath: string,
): Promise<LocalDocumentContent> {
  const extension = path.extname(filePath).toLowerCase()
  const baseName = path.basename(filePath).toLowerCase()
  const stat = await fs.stat(filePath)
  if (!stat.isFile()) throw new Error('目标不是文件')

  if (extension === '.pdf') {
    const { PDFParse } = require('pdf-parse') as {
      PDFParse: new (input: { data: Buffer }) => {
        getText: () => Promise<{ text?: string }>
        destroy?: () => Promise<void>
      }
    }
    const parser = new PDFParse({ data: await fs.readFile(filePath) })
    try {
      const result = await parser.getText()
      return { content: String(result.text ?? ''), format: 'pdf' }
    } finally {
      await parser.destroy?.().catch(() => {})
    }
  }

  if (extension === '.docx') {
    const mammoth = require('mammoth') as {
      extractRawText: (input: { path: string }) => Promise<{ value: string }>
    }
    const result = await mammoth.extractRawText({ path: filePath })
    return { content: String(result.value ?? ''), format: 'docx' }
  }

  if (extension === '.doc' || extension === '.xls' || extension === '.xlsx') {
    throw new Error(
      `暂不支持旧版 ${extension} 文件，请另存为 .docx、.csv 或 PDF 后重试`,
    )
  }

  if (
    !TEXT_EXTENSIONS.has(extension) &&
    !TEXT_FILENAMES.has(baseName) &&
    !baseName.startsWith('.env.')
  ) {
    throw new Error(`暂不支持读取 ${extension || '该'} 格式`)
  }
  if (stat.size > MAX_TEXT_BYTES) {
    throw new Error('文件超过 12MB，请先拆分或另存为较小文件')
  }
  return {
    content: await fs.readFile(filePath, 'utf8'),
    format:
      baseName === '.env' || baseName.startsWith('.env.')
        ? 'env'
        : extension
          ? extension.replace(/^\./, '')
          : baseName.replace(/^\./, '') || 'text',
  }
}
