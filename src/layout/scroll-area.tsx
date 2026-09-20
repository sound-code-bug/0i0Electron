import {
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";
import { cn } from "@/lib/utils";

interface ScrollAreaProps {
  children: ReactNode;
  className?: string;
  viewportRef?: RefObject<HTMLDivElement | null>;
  showScrollbar?: boolean;
}

const MIN_SCROLLABLE_OVERFLOW = 20;

export function ScrollArea({
  children,
  className = "",
  viewportRef,
  showScrollbar = true,
}: ScrollAreaProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const localViewportRef = useRef<HTMLDivElement | null>(null);

  const setViewport = useCallback(
    (node: HTMLDivElement | null) => {
      localViewportRef.current = node;
      if (viewportRef) viewportRef.current = node;
    },
    [viewportRef],
  );

  useEffect(() => {
    const root = rootRef.current;
    const viewport = localViewportRef.current;
    if (!root || !viewport || typeof MutationObserver === "undefined") return;

    const syncScrollableState = () => {
      const hasVerticalOverflow =
        viewport.scrollHeight - viewport.clientHeight > MIN_SCROLLABLE_OVERFLOW;
      const hasHorizontalOverflow =
        viewport.scrollWidth - viewport.clientWidth > MIN_SCROLLABLE_OVERFLOW;
      root.dataset.scrollable =
        hasVerticalOverflow || hasHorizontalOverflow ? "true" : "false";
    };

    let frame = 0;
    const scheduleSync = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        viewport.dispatchEvent(new Event("scroll"));
        syncScrollableState();
      });
    };

    const observer = new MutationObserver((records) => {
      if (records.every((record) => record.target === viewport)) return;
      scheduleSync();
    });
    observer.observe(viewport, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(scheduleSync);
    resizeObserver?.observe(viewport);

    syncScrollableState();
    const settleTimer = window.setTimeout(syncScrollableState, 600);

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
    };
  }, []);

  return (
    <BaseScrollArea.Root
      ref={rootRef}
      className={cn(
        "group/scroll relative min-h-0 min-w-0 overflow-hidden",
        className,
      )}
    >
      <BaseScrollArea.Viewport
        ref={setViewport}
        className="h-full w-full"
      >
        {children}
      </BaseScrollArea.Viewport>
      {showScrollbar && (
        <BaseScrollArea.Scrollbar
          orientation="vertical"
          className="
            pointer-events-none absolute bottom-2 right-1.5 top-2 w-1.5
            bg-transparent opacity-0 transition-opacity duration-200
            group-data-[scrollable=false]/scroll:hidden
            group-hover/scroll:pointer-events-auto group-hover/scroll:opacity-100
            group-focus-within/scroll:pointer-events-auto group-focus-within/scroll:opacity-100
            data-[scrolling]:pointer-events-auto data-[scrolling]:opacity-100
          "
        >
          <BaseScrollArea.Thumb className="block h-full w-full rounded-full bg-slate-400 transition-colors hover:bg-slate-500 dark:bg-slate-600 dark:hover:bg-slate-500" />
        </BaseScrollArea.Scrollbar>
      )}
    </BaseScrollArea.Root>
  );
}
