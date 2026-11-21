import { useCallback, useEffect, useRef, useState } from "react";

const STICK_TO_BOTTOM_DISTANCE = 24;

/**
 * Chat scroll ownership:
 * - While the viewport is following the conversation, streamed content may keep it pinned.
 * - A user scroll upward immediately releases that ownership until the viewport reaches
 *   the real bottom again, or the user explicitly returns to the latest message.
 * - Content growth by itself must not release ownership, otherwise streaming and a user's
 *   upward scroll race against each other and the timeline repeatedly snaps back.
 */
export function useChatScroll<T extends HTMLElement = HTMLDivElement>() {
  const viewportRef = useRef<T>(null);
  const followingRef = useRef(true);
  const previousScrollTopRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [isScrollable, setIsScrollable] = useState(false);

  const stopFollowing = useCallback(() => {
    followingRef.current = false;
    setShowScrollToBottom(true);
  }, []);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = "auto") => {
      const viewport = viewportRef.current;
      followingRef.current = true;
      setShowScrollToBottom(false);
      if (!viewport) return;
      viewport.scrollTo({ top: viewport.scrollHeight, behavior });
    },
    [],
  );

  const followIfNeeded = useCallback(
    (behavior: ScrollBehavior = "auto") => {
      if (followingRef.current) scrollToBottom(behavior);
    },
    [scrollToBottom],
  );

  const resetToBottom = useCallback(() => {
    followingRef.current = true;
    setShowScrollToBottom(false);
    const scroll = () => {
      if (!followingRef.current) return;
      const viewport = viewportRef.current;
      if (!viewport) return;
      viewport.scrollTop = viewport.scrollHeight;
      previousScrollTopRef.current = viewport.scrollTop;
    };
    scroll();
    requestAnimationFrame(scroll);
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const syncPosition = () => {
      const top = viewport.scrollTop;
      const distance =
        viewport.scrollHeight - top - viewport.clientHeight;
      const movedUp = top < previousScrollTopRef.current - 1;
      const atBottom = distance <= STICK_TO_BOTTOM_DISTANCE;
      const content = viewport.firstElementChild;
      const contentPaddingBottom = content
        ? Number.parseFloat(getComputedStyle(content).paddingBottom) || 0
        : 0;
      // 贴底状态会移除消息内容的条件尾随留白。计算是否可滚动时先剔除
      // 这段留白，避免 padding 变化反过来反复切换 scrollable 状态。
      const naturalScrollHeight =
        viewport.scrollHeight - contentPaddingBottom;
      const scrollable =
        naturalScrollHeight > viewport.clientHeight + 1;
      setIsAtBottom(atBottom);
      setIsScrollable(scrollable);

      /*
       * Reaching the real bottom always re-establishes follow mode. Content shrink
       * (for example the thinking panel giving way to the reply bubble) can lower
       * scrollTop while the viewport is still pinned to the bottom; treating that
       * programmatic adjustment as a user scroll would release follow mode and make
       * the next streaming update jump back to the latest message.
       */
      if (atBottom) {
        followingRef.current = true;
        setShowScrollToBottom(false);
      } else if (movedUp) {
        followingRef.current = false;
        setShowScrollToBottom(true);
      } else if (!followingRef.current) {
        setShowScrollToBottom(true);
      }

      previousScrollTopRef.current = top;
    };

    const handleWheel = (event: WheelEvent) => {
      const canScroll =
        viewport.scrollHeight >
        viewport.clientHeight + STICK_TO_BOTTOM_DISTANCE;
      if (canScroll && event.deltaY < 0) stopFollowing();
    };
    const handleTouchStart = (event: TouchEvent) => {
      touchStartYRef.current = event.touches[0]?.clientY ?? null;
    };
    const handleTouchMove = (event: TouchEvent) => {
      const startY = touchStartYRef.current;
      const currentY = event.touches[0]?.clientY;
      if (startY != null && currentY != null && currentY > startY) {
        stopFollowing();
      }
    };
    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "PageUp" ||
        event.key === "Home" ||
        event.key === "ArrowUp"
      ) {
        stopFollowing();
      }
    };

    previousScrollTopRef.current = viewport.scrollTop;
    syncPosition();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(syncPosition);
    resizeObserver?.observe(viewport);
    if (viewport.firstElementChild) {
      resizeObserver?.observe(viewport.firstElementChild);
    }
    viewport.addEventListener("scroll", syncPosition, { passive: true });
    viewport.addEventListener("wheel", handleWheel, { passive: true });
    viewport.addEventListener("touchstart", handleTouchStart, {
      passive: true,
    });
    viewport.addEventListener("touchmove", handleTouchMove, {
      passive: true,
    });
    viewport.addEventListener("touchend", handleTouchEnd, {
      passive: true,
    });
    viewport.addEventListener("keydown", handleKeyDown);

    return () => {
      resizeObserver?.disconnect();
      viewport.removeEventListener("scroll", syncPosition);
      viewport.removeEventListener("wheel", handleWheel);
      viewport.removeEventListener("touchstart", handleTouchStart);
      viewport.removeEventListener("touchmove", handleTouchMove);
      viewport.removeEventListener("touchend", handleTouchEnd);
      viewport.removeEventListener("keydown", handleKeyDown);
    };
  }, [stopFollowing]);

  return {
    viewportRef,
    showScrollToBottom,
    isAtBottom,
    isScrollable,
    scrollToBottom,
    followIfNeeded,
    resetToBottom,
    stopFollowing,
  };
}
