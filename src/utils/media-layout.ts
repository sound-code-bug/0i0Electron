/**
 * 对话里图片的统一宽度：生成占位、失败占位、成品图共用，
 * 出图前后同尺寸不跳动。横屏图放宽到 420 显大，竖屏（含方图）
 * 保持 300 免得高度过高；高度 = 宽度 / 比例。
 * 点击放大预览不受此限。窗口更窄时按可用宽度继续收缩。
 */
export const CHAT_IMAGE_WIDTH = 420;
export const CHAT_IMAGE_PORTRAIT_WIDTH = 300;

/** 按宽高比取对话图片宽度，占位与成品图必须共用，保证同尺寸。 */
export function chatImageWidth(ratio: number): number {
  return ratio > 1 ? CHAT_IMAGE_WIDTH : CHAT_IMAGE_PORTRAIT_WIDTH;
}
export const CHAT_MEDIA_MAX_WIDTH = 760;
export const CHAT_MEDIA_MAX_HEIGHT = 520;
export const PREVIEW_MEDIA_MAX_WIDTH = 1200;
export const PREVIEW_MEDIA_MAX_HEIGHT = 760;

export interface MediaFrame {
  height: number;
  width: number;
}

export function parseMediaAspect(value?: null | number | string): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : 16 / 9;
  }
  const matched = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(
    String(value ?? ""),
  );
  if (!matched) return 16 / 9;
  const width = Number(matched[1]);
  const height = Number(matched[2]);
  return width > 0 && height > 0 ? width / height : 16 / 9;
}

export function fitMediaFrame(
  ratio: number,
  maxWidth: number,
  maxHeight: number,
  viewportWidth = Number.POSITIVE_INFINITY,
  viewportHeight = Number.POSITIVE_INFINITY,
  widthFraction = 0.86,
  heightFraction = 0.58,
): MediaFrame {
  const safeRatio = Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9;
  const availableWidth = Math.max(
    1,
    Math.min(maxWidth, viewportWidth * widthFraction),
  );
  const availableHeight = Math.max(
    1,
    Math.min(maxHeight, viewportHeight * heightFraction),
  );
  const width = Math.max(
    1,
    Math.min(availableWidth, availableHeight * safeRatio),
  );
  const height = Math.max(1, width / safeRatio);
  return {
    width: Math.round(width * 100) / 100,
    height: Math.round(height * 100) / 100,
  };
}
