import { describe, expect, it } from 'vitest'

import { parseDelimitedPreview } from './delimited-preview'

describe('parseDelimitedPreview', () => {
  it('parses quoted CSV fields and detects semicolons', () => {
    const result = parseDelimitedPreview(
      '"iccid";"channel";"note"\n"001";"A;B";"line 1\nline 2"\n',
      'csv',
    )

    expect(result?.delimiter).toBe(';')
    expect(result?.rows).toEqual([
      ['iccid', 'channel', 'note'],
      ['001', 'A;B', 'line 1\nline 2'],
    ])
  })

  it('returns null for ordinary text files', () => {
    expect(parseDelimitedPreview('a,b\n1,2', 'txt')).toBeNull()
  })
})
