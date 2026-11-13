import { app } from 'electron'
import fs from 'node:fs'
import { openDesktopTarget } from '../electron/main/open-path'

const target = 'C:\\Users\\maobo\\Desktop\\桌面\\测试文档.txt'
const output = 'C:\\Users\\maobo\\AppData\\Local\\Temp\\0i0-open-path-test.json'

app.whenReady().then(async () => {
  try {
    const result = await openDesktopTarget(target)
    fs.writeFileSync(output, JSON.stringify({ ok: true, result }), 'utf8')
  } catch (error) {
    fs.writeFileSync(
      output,
      JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
      'utf8',
    )
  } finally {
    app.quit()
  }
})
