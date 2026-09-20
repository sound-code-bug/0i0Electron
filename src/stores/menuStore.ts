import { create } from 'zustand'
import {
  getClientMenus,
  type ClientMenuItem,
} from '@/services/api/client-menu'

interface MenuState {
  menus: ClientMenuItem[]
  loading: boolean
  loaded: boolean
  loadMenus: () => Promise<void>
}

let loadPromise: Promise<void> | null = null

/** 客户端菜单状态：只使用后端配置，接口失败时保持空菜单。 */
export const useMenuStore = create<MenuState>((set) => ({
  menus: [],
  loading: false,
  loaded: false,
  loadMenus: async () => {
    if (loadPromise) return loadPromise

    set({ loading: true })
    loadPromise = getClientMenus()
      .then((menus) => set({ menus, loaded: true }))
      .catch(() => set({ menus: [], loaded: true }))
      .finally(() => {
        set({ loading: false })
        loadPromise = null
      })

    return loadPromise
  },
}))
