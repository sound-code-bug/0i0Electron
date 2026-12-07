/**
 * 自建供应商的连通性探测（主进程执行）。
 *
 * 渲染进程直接 fetch 别人的域名会被 CORS 拦掉，所以放在主进程用 net/fetch 发。
 * 只做两件事：确认地址写对了、Key 能用；顺便把供应商支持的模型名捞回来，
 * 免得用户对着文档手抄模型名。
 */

export type ModelProviderProtocol = 'chat' | 'responses' | 'anthropic' | 'gemini'

export interface ModelProviderProbeInput {
  baseUrl: string
  apiKey?: string
  protocol: ModelProviderProtocol
}

export interface ModelProviderProbeResult {
  ok: boolean
  status: number
  models: string[]
  message: string
  /** 实际请求的地址，地址写错时用它排查 */
  url: string
}

export interface ModelProviderApi {
  probe(input: ModelProviderProbeInput): Promise<ModelProviderProbeResult>
}
