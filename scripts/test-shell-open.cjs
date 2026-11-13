const { app, shell } = require('electron')
const fs = require('node:fs')

const target = 'C:\\Users\\maobo\\Desktop\\桌面\\测试文档.txt'
const output = 'C:\\Users\\maobo\\AppData\\Local\\Temp\\0i0-shell-open-result.json'

app.whenReady().then(async () => {
  const startedAt = Date.now()
  const error = await shell.openPath(target)
  fs.writeFileSync(
    output,
    JSON.stringify({
      ok: !error,
      error,
      elapsedMs: Date.now() - startedAt,
      target,
    }),
    'utf8',
  )
  app.quit()
})
