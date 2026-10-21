export interface DelimitedPreview {
  rows: string[][]
  delimiter: string
  columnCount: number
  truncatedRows: boolean
}

const MAX_PREVIEW_ROWS = 500
const MAX_PREVIEW_COLUMNS = 40

function detectDelimiter(content: string, extension?: string): string {
  if (extension === 'tsv') return '\t'
  const sample = content.slice(0, 4096)
  const candidates = [',', ';', '\t', '|']
  return candidates.reduce((best, candidate) => {
    const count = sample.split(candidate).length - 1
    const bestCount = sample.split(best).length - 1
    return count > bestCount ? candidate : best
  }, ',')
}

export function parseDelimitedPreview(
  content: string,
  extension?: string,
): DelimitedPreview | null {
  if (!content.trim()) return null
  const normalizedExtension = extension?.toLowerCase()
  if (
    normalizedExtension &&
    !['csv', 'tsv'].includes(normalizedExtension)
  ) {
    return null
  }

  const delimiter = detectDelimiter(content, normalizedExtension)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let truncatedRows = false

  const appendRow = () => {
    row.push(field)
    if (rows.length < MAX_PREVIEW_ROWS) {
      rows.push(row.slice(0, MAX_PREVIEW_COLUMNS))
    } else {
      truncatedRows = true
    }
    row = []
    field = ''
  }

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index]
    if (inQuotes) {
      if (character === '"' && content[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        inQuotes = false
      } else {
        field += character
      }
      continue
    }

    if (character === '"') {
      inQuotes = true
    } else if (character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n') {
      appendRow()
    } else if (character !== '\r') {
      field += character
    }
  }

  if (field !== '' || row.length > 0) {
    appendRow()
  }

  while (rows.length > 1 && rows[rows.length - 1].every((cell) => !cell)) {
    rows.pop()
  }

  const columnCount = rows.reduce(
    (maximum, current) => Math.max(maximum, current.length),
    0,
  )
  if (rows.length === 0 || columnCount < 2) return null

  return {
    rows,
    delimiter,
    columnCount,
    truncatedRows,
  }
}
