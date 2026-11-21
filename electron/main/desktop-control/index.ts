import { ipcMain } from 'electron'

import type {
  DesktopControlActOptions,
  DesktopControlFocusOptions,
  DesktopControlObserveOptions,
  DesktopControlPeekOptions,
  DesktopControlStartOptions,
  DesktopControlWaitOptions,
} from '../../../src/types/desktop-control'
import { DesktopControlService } from './service'

let service: DesktopControlService | null = null

export function registerDesktopControlHandlers(): void {
  if (service) return
  service = new DesktopControlService()

  ipcMain.handle(
    'desktop-control:start',
    (_event, payload: DesktopControlStartOptions = {}) =>
      service!.start(payload),
  )
  ipcMain.handle('desktop-control:stop', () => service!.stop('ipc'))
  ipcMain.handle(
    'desktop-control:peek',
    (_event, payload: DesktopControlPeekOptions = {}) =>
      service!.peek(payload as Record<string, unknown>),
  )
  ipcMain.handle(
    'desktop-control:observe',
    (_event, payload: DesktopControlObserveOptions = {}) =>
      service!.observe(payload as Record<string, unknown>),
  )
  ipcMain.handle(
    'desktop-control:act',
    (_event, payload: DesktopControlActOptions) =>
      service!.act(payload as unknown as Record<string, unknown>),
  )
  ipcMain.handle(
    'desktop-control:wait',
    (_event, payload: DesktopControlWaitOptions = {}) =>
      service!.wait(payload as Record<string, unknown>),
  )
  ipcMain.handle('desktop-control:windows', () => service!.windows())
  ipcMain.handle(
    'desktop-control:focus',
    (_event, payload: DesktopControlFocusOptions = {}) =>
      service!.focus(payload as Record<string, unknown>),
  )
  ipcMain.handle('desktop-control:status', () => service!.status())
  ipcMain.handle('desktop-control:pause', () => service!.pause())
  ipcMain.handle('desktop-control:resume', () => service!.resume())
}

export function disposeDesktopControl(): void {
  service?.dispose()
  service = null
}
