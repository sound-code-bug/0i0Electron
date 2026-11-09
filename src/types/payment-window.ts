export interface PaymentWindowApi {
  open: (url: string) => Promise<{ ok: boolean; error?: string }>
  close: () => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    paymentWindow?: PaymentWindowApi
  }
}

export {}
