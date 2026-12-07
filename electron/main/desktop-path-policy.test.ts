import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  assertDesktopPathAllowed,
  matchedSensitiveReadRoot,
} from './desktop-path-policy'

describe('desktop path policy', () => {
  it('keeps Windows content outside the readable boundary', () => {
    const windowsRoot = process.env.SystemRoot || 'C:\\Windows'
    expect(matchedSensitiveReadRoot(path.join(windowsRoot, 'win.ini'))).not.toBe(
      '',
    )
    expect(() =>
      assertDesktopPathAllowed(path.join(windowsRoot, 'win.ini')),
    ).toThrow(/禁止访问系统目录/)
  })

  it('allows normal user content', () => {
    const target = path.join(os.homedir(), 'Documents', 'notes.txt')
    expect(() => assertDesktopPathAllowed(target)).not.toThrow()
  })
})
