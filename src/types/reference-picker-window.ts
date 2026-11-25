/** 参考图选择窗口回传给主窗口的选中结果 */
export interface ReferencePickerSelection {
  /** 维度 key，与 REF_TYPES 一致 */
  type: string
  /** 图片 data URL */
  dataUrl: string
  /** 卡片标题或本地文件名 */
  name?: string
}

/** 从窗口「已选」托盘移除某个维度时回传的消息 */
export interface ReferencePickerRemoval {
  type: string
}

export interface ReferencePickerWindowApi {
  /**
   * 打开（或聚焦已存在的）独立参考图选择窗口，并定位到指定维度。
   * multi=true 时选中后不关闭窗口，可以连续选多张（每个维度一张）。
   */
  open: (type?: string, multi?: boolean) => Promise<{ ok: boolean }>
  /** 关闭选择器窗口（渲染层自绘顶栏的关闭按钮用）。 */
  close: () => Promise<{ ok: boolean }>
  /** 把选中结果发回发起窗口；单次模式由主进程转发后自动关闭窗口。 */
  select: (payload: ReferencePickerSelection) => Promise<{ ok: boolean }>
  /** 主窗口订阅选中结果，返回取消订阅函数。 */
  onSelected: (
    callback: (payload: ReferencePickerSelection) => void,
  ) => () => void
  /** 窗口底部托盘移除某个维度：通知主窗口删掉对应附件。 */
  remove: (type: string) => Promise<{ ok: boolean }>
  /** 主窗口订阅「托盘移除」，返回取消订阅函数。 */
  onRemoved: (
    callback: (payload: ReferencePickerRemoval) => void,
  ) => () => void
}

declare global {
  interface Window {
    referencePickerWindow?: ReferencePickerWindowApi
  }
}

export {}
