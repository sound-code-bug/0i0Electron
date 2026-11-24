/** 参考图选择窗口回传给主窗口的选中结果 */
export interface ReferencePickerSelection {
  /** 维度 key，与 REF_TYPES 一致 */
  type: string
  /** 图片 data URL */
  dataUrl: string
  /** 卡片标题或本地文件名 */
  name?: string
}

export interface ReferencePickerWindowApi {
  /** 打开（或聚焦已存在的）独立参考图选择窗口，并定位到指定维度。 */
  open: (type?: string) => Promise<{ ok: boolean }>
  /** 关闭选择器窗口（渲染层自绘顶栏的关闭按钮用）。 */
  close: () => Promise<{ ok: boolean }>
  /** 把选中结果发回发起窗口，主进程转发后自动关闭选择器窗口。 */
  select: (payload: ReferencePickerSelection) => Promise<{ ok: boolean }>
  /** 主窗口订阅选中结果，返回取消订阅函数。 */
  onSelected: (
    callback: (payload: ReferencePickerSelection) => void,
  ) => () => void
}

declare global {
  interface Window {
    referencePickerWindow?: ReferencePickerWindowApi
  }
}

export {}
