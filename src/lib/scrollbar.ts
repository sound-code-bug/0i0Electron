/**
 * 全局统一滚动条的显隐驱动（外观在 index.css）。
 *
 * 平时所有滚动条完全透明；某个容器滚动时给它加 `.is-scrolling`，
 * 停止滚动 700ms 后移除，滑块随 CSS transition 淡入淡出。
 * 用捕获阶段监听 document 的 scroll 事件，一处覆盖全部滚动容器：
 * 页面主滚动、分类栏、弹窗、代码块、虚拟列表内部容器都不用单独接。
 */

const HIDE_DELAY_MS = 700;

let installed = false;

export function installAutoHideScrollbars() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  const timers = new WeakMap<Element, number>();

  document.addEventListener(
    "scroll",
    (event) => {
      const target =
        event.target === document
          ? document.scrollingElement
          : (event.target as Element | null);
      if (!target || target.nodeType !== 1) return;

      target.classList.add("is-scrolling");
      const pending = timers.get(target);
      if (pending) window.clearTimeout(pending);
      timers.set(
        target,
        window.setTimeout(() => {
          target.classList.remove("is-scrolling");
          timers.delete(target);
        }, HIDE_DELAY_MS),
      );
    },
    { capture: true, passive: true },
  );
}
