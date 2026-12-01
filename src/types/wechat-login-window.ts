export interface WechatLoginWindowApi {
  open: (url: string) => Promise<{ ok: boolean; error?: string }>
  close: () => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    wechatLoginWindow?: WechatLoginWindowApi
  }
}

export {}
