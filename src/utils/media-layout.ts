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
