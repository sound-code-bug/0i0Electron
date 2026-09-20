import { create } from 'zustand'
import {
  getSystemConfig,
  type SystemConfig,
} from '@/services/api/client-system-config'

interface SystemConfigState {
  config: SystemConfig | null
  loading: boolean
  loaded: boolean
  loadConfig: () => Promise<void>
}

let loadPromise: Promise<void> | null = null

export const useSystemConfigStore = create<SystemConfigState>((set) => ({
  config: null,
  loading: false,
  loaded: false,
  loadConfig: async () => {
    if (loadPromise) return loadPromise

    set({ loading: true })
    loadPromise = getSystemConfig()
      .then((config) => {
        set({ config, loaded: true })
        document.title =
          config?.site_name || config?.logo_title || 'AI剧情对话'

        if (config?.favicon) {
          let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
          if (!icon) {
            icon = document.createElement('link')
            icon.rel = 'icon'
            document.head.appendChild(icon)
          }
          icon.href = config.favicon
        }
      })
      .catch(() => {
        set({ loaded: true })
      })
      .finally(() => {
        set({ loading: false })
        loadPromise = null
      })

    return loadPromise
  },
}))
