import { nativeImage } from 'electron'
import path from 'node:path'

/**
 * 统一的窗口图标加载。Windows 任务栏在 BrowserWindow 创建瞬间就会抓取图标，
 * 创建后再调 setIcon() 存在竞态，会偶发显示 electron.exe 的默认图标。
 * 因此所有可见窗口必须在构造参数里直接传 icon。
 */
export function loadWindowIcon(): Electron.NativeImage | undefined {
  const appRoot = process.env.APP_ROOT ?? path.join(__dirname, '../..')
  const iconPath = process.env.VITE_DEV_SERVER_URL
    ? path.join(appRoot, 'build', 'icon.png')
    : path.join(process.resourcesPath, 'icon.png')

  const icon = nativeImage.createFromPath(iconPath)
  if (icon.isEmpty()) return undefined
  return icon.resize({ width: 256, height: 256, quality: 'best' })
}
