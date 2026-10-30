export interface ExternalBrowserApi {
  execute(
    action: string,
    args?: Record<string, unknown>,
  ): Promise<unknown>
}
