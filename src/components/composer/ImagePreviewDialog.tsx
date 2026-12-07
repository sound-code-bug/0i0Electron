import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { Download, ImageOff, Loader2, X } from "lucide-react";
import { downloadImage } from "@/utils/download";

interface ImagePreviewDialogProps {
  src: string;
  alt?: string;
  fileName?: string;
  onClose: () => void;
  style?: CSSProperties;
}

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function imageFilename(url: string, fallback?: string): string {
  if (fallback?.trim()) return fallback.trim();
  const pathname = url.split("?")[0]?.split("#")[0] ?? "";
  const name = pathname.split("/").pop()?.trim();
  return name || `image-${Date.now()}.jpg`;
}

/**
 * 全屏沉浸式大图预览。
 *
 * 预览层从顶部菜单栏下方开始，背后是聊天界面的毛玻璃虚化。
 * 图片尽可能占满可用空间；点击图片以外的任意位置（或 Esc）关闭。
 * 不放置任何悬浮控件遮挡图片；下载用 Ctrl/Cmd + S 静默触发。
 * 交互：滚轮缩放（以指针为中心）、双击切换适应/2 倍、放大后拖拽平移。
 */
export default function ImagePreviewDialog({
  src,
  alt = "图片预览",
  fileName,
  onClose,
  style,
}: ImagePreviewDialogProps) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  // 有顶部菜单栏时，预览从菜单栏下方开始，给菜单条预留位置（微信桌面端风格）
  const [hasMenuBar] = useState<boolean>(() =>
    typeof document === "undefined"
      ? false
      : Boolean(document.querySelector('[data-with-menubar="true"]')),
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  /** 按指定倍率缩放；传入指针坐标时以指针位置为中心，否则以画面中心缩放。 */
  const zoomAt = useCallback((target: number, clientX?: number, clientY?: number) => {
    const previous = zoomRef.current;
    const next = clamp(target, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(next - previous) < 0.001) return;

    let nextOffset = offsetRef.current;
    if (clientX !== undefined && clientY !== undefined && previous > 1) {
      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        const px = clientX - (rect.left + rect.width / 2);
        const py = clientY - (rect.top + rect.height / 2);
        const ratio = next / previous;
        nextOffset = {
          x: px - (px - offsetRef.current.x) * ratio,
          y: py - (py - offsetRef.current.y) * ratio,
        };
      }
    }
    if (next <= 1) nextOffset = { x: 0, y: 0 };

    zoomRef.current = next;
    offsetRef.current = nextOffset;
    setZoom(next);
    setOffset(nextOffset);
  }, []);

  const resetZoom = useCallback(() => zoomAt(1), [zoomAt]);

  const download = useCallback(async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadImage(src, imageFilename(src, fileName));
    } finally {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
      downloadTimerRef.current = window.setTimeout(() => setDownloading(false), 500);
    }
  }, [src, fileName, downloading]);

  // 卸载时清理下载计时器
  useEffect(
    () => () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    },
    [],
  );

  // 锁定背景滚动 + 键盘快捷键
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        download();
      } else if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "+" || event.key === "=") {
        zoomAt(zoomRef.current + 0.2);
      } else if (event.key === "-") {
        zoomAt(zoomRef.current - 0.2);
      } else if (event.key === "0") {
        resetZoom();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, resetZoom, zoomAt, download]);

  // 滚轮缩放：用原生非 passive 监听才能阻止页面滚动
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(
        zoomRef.current * Math.exp(-event.deltaY * 0.0015),
        event.clientX,
        event.clientY,
      );
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (zoomRef.current <= 1) return;
    event.stopPropagation();
    dragRef.current = {
      px: event.clientX,
      py: event.clientY,
      ox: offsetRef.current.x,
      oy: offsetRef.current.y,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLImageElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const next = {
      x: drag.ox + event.clientX - drag.px,
      y: drag.oy + event.clientY - drag.py,
    };
    offsetRef.current = next;
    setOffset(next);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLImageElement>) => {
    event.stopPropagation();
    zoomAt(zoomRef.current > 1 ? 1 : 2, event.clientX, event.clientY);
  };

  const stopBubble = (event: ReactMouseEvent) => event.stopPropagation();

  const name = fileName || alt;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
      className={`fixed inset-x-0 bottom-0 z-[100] overflow-hidden bg-black/70 backdrop-blur-2xl backdrop-saturate-150 animate-preview-backdrop-in ${
        hasMenuBar ? "top-9" : "top-0"
      }`}
    >
      {/* 柔和的暗角，让视线聚焦在图片上 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(0,0,0,0.45)_100%)]"
      />

      {/* 图片舞台：点击这里的空白区域会冒泡到根节点并关闭预览 */}
      <div
        ref={stageRef}
        className="absolute inset-0 flex items-center justify-center px-4 py-12 sm:p-10"
      >
        {failed ? (
          <div
            onClick={stopBubble}
            className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-black/30 px-10 py-8 text-white/70 backdrop-blur-md"
          >
            <ImageOff className="size-8 text-white/50" />
            <span className="text-sm">图片加载失败</span>
            <span className="max-w-[280px] truncate text-xs text-white/45">{name}</span>
          </div>
        ) : (
          <div
            className="animate-preview-image-in flex h-full w-full items-center justify-center"
            style={{ animationDelay: "40ms" }}
          >
            <img
              src={src}
              alt={alt}
              draggable={false}
              onError={() => setFailed(true)}
              onClick={stopBubble}
              onDoubleClick={onDoubleClick}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className={`max-h-full max-w-full select-none rounded-lg object-contain shadow-[0_24px_90px_rgba(0,0,0,0.6)] ${
                zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
              }`}
              style={{
                ...style,
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
                transition: dragging ? "none" : "transform 160ms cubic-bezier(0.22,1,0.36,1)",
              }}
            />
          </div>
        )}
      </div>

      {/* 右上角：关闭（纯图标，无背景无边框） */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        aria-label="关闭预览"
        title="关闭预览 (Esc)"
        className="absolute right-3 top-3 flex size-8 items-center justify-center text-white/70 drop-shadow transition hover:scale-110 hover:text-white active:scale-95 sm:right-5 sm:top-4 sm:size-9"
      >
        <X className="size-[18px] stroke-[1.8] sm:size-5" />
      </button>

      {/* 右下角：下载（纯图标，无背景无边框） */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void download();
        }}
        disabled={downloading}
        aria-label="下载图片"
        title="下载图片 (Ctrl+S)"
        className="absolute bottom-3 right-3 flex size-8 items-center justify-center text-white/70 drop-shadow transition hover:scale-110 hover:text-white active:scale-95 disabled:opacity-50 sm:bottom-5 sm:right-5 sm:size-9"
      >
        {downloading ? (
          <Loader2 className="size-[18px] animate-spin stroke-[1.8] sm:size-5" />
        ) : (
          <Download className="size-[18px] stroke-[1.8] sm:size-5" />
        )}
      </button>
    </div>,
    document.body,
  );
}
