import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import type { DialogueMessage } from "../data";

/**
 * 右侧「消息目录」（借鉴 Hermes）。
 *
 * 结构分两层，互不牵连：
 *
 * 1. 刻度列：贴消息区右边缘的一条窄轨，每条可见消息一根短横线，
 *    **等距排列** —— 间距只由条目数量和轨道高度决定，不随消息长短变化。
 * 2. 摘要面板：**独立**的浮层，绝对定位在刻度列左侧（不是刻度列的一部分）。
 *    悬停某根刻度时展开，并让「被悬停的那一行」与这根刻度齐平，所以弹窗
 *    永远出现在刻度左边、指着的那一条上，不会跑到上方或压住刻度。
 *
 * 悬停反馈是「一段」而不是一根：以光标下的刻度为中心，上下各三级渐次变长、
 * 变亮，像手电筒扫过；刻度本身不加底色、不加描边，只有长度与颜色变化。
 * 所有变化都走 transition，鼠标滑动时是连续过渡而不是逐格跳变。
 *
 * 流畅度关键：
 * - 面板常驻 DOM，靠 data-open 切 opacity / transform / 背景。挂载/卸载 +
 *   keyframes 在「展开到一半又收回」时会突跳，常驻 + transition 才能无缝反向。
 * - hover intent：进入 70ms 展开、离开留 160ms 缓冲，鼠标从刻度挪进面板不误收。
 * - 面板位置与内部滚动都由常量推出来（不读 DOM），不会晚一帧才对齐。
 */
/** 以视口 35% 处的横线判断「当前读到哪一条」，比顶部更接近阅读视线。 */
const ACTIVE_LINE_RATIO = 0.35;
/** 鼠标停留这么久才展开：太快会闪，太慢显迟钝。 */
const OPEN_DELAY_MS = 70;
/** 离开缓冲：够鼠标从刻度挪到面板，又不至于赖着不走。 */
const CLOSE_DELAY_MS = 160;
/** 鼠标离开刻度列后，刻度上的高亮再留一会儿，横向扫过相邻刻度时不闪。 */
const GLOW_FADE_MS = 110;
/** 相邻刻度的标准中心距：间距一致，才能当成一把「尺」来读。 */
const TICK_SPACING = 18;
/** 刻度列高度上下限：条数少时短一截，条数多时封顶，间距在列内等比压缩 */
const RAIL_TRACK_MIN = 96;
const RAIL_TRACK_MAX = 420;
/** 刻度列最多占消息区高度的比例：窗口矮时收一档，避免刻度被裁掉 */
const RAIL_TRACK_MAX_VIEWPORT_RATIO = 0.62;
/** 悬停联动的作用半径：上下各三级，再远回到常态 */
const PROXIMITY_RANGE = 3;
/** 面板每行固定高度：固定值才能真正算准「第 N 条」落在哪个 Y 上 */
const PANEL_ROW_HEIGHT = 30;
/** 面板内边距 */
const PANEL_PADDING = 6;
/** 面板最大高度 */
const PANEL_MAX_HEIGHT = 432;
/** 面板与容器上下边缘的安全距离 */
const PANEL_EDGE_MARGIN = 10;

/**
 * 刻度列高度：按「条数 × 标准间距」算，再夹进视口可用范围。
 * 夹取后间距仍严格相等（只是等比变小），不会出现有的宽有的窄。
 */
function computeRailTrackHeight(count: number, viewportHeight = 0) {
  if (count <= 0) return 0;
  const wanted = count * TICK_SPACING;
  const cap =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.min(
          RAIL_TRACK_MAX,
          Math.max(RAIL_TRACK_MIN, viewportHeight * RAIL_TRACK_MAX_VIEWPORT_RATIO),
        )
      : RAIL_TRACK_MAX;
  return Math.round(Math.min(Math.max(wanted, RAIL_TRACK_MIN), cap));
}

export interface MessageRailItem {
  key: string;
  role: DialogueMessage["role"];
  /** 说话人（用户 / 角色名 / 旁白） */
  speaker: string;
  /** 摘要，列表里单行截断 */
  label: string;
  timestamp?: number;
}

interface MessageRailProps {
  items: MessageRailItem[];
  /** 消息滚动容器：用来监听阅读位置，也用来做跳转 */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** 跳转完成后的回调（用于目标消息高亮闪现） */
  onJump?: (key: string) => void;
}

function findRow(viewport: HTMLElement, key: string) {
  for (const row of viewport.querySelectorAll<HTMLElement>(
    "[data-message-row]",
  )) {
    if (row.dataset.messageRow === key) return row;
  }
  return null;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export default function MessageRail({
  items,
  viewportRef,
  onJump,
}: MessageRailProps) {
  const [open, setOpen] = useState(false);
  /** 当前读到的消息（滚动决定） */
  const [activeKey, setActiveKey] = useState<string | null>(null);
  /** 鼠标悬停到的那根刻度；决定面板展开位置与联动高亮 */
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  /**
   * 光标正下方的那根刻度：只负责「刻度列本身」的即时反馈。
   *
   * 和 hoverIndex 分开是因为两者的生命周期不同：hoverIndex 要一直留到面板收起，
   * 否则面板会在淡出途中跳回中间；而刻度列的高亮必须在鼠标一贴上去的**当帧**
   * 就出现，不能等那 70ms 的展开延迟，鼠标离开刻度列后也要立刻退场。
   */
  const [glowIndex, setGlowIndex] = useState<number | null>(null);
  /** 消息区可视高度：矮窗口下刻度列要跟着收一档 */
  const [viewportHeight, setViewportHeight] = useState(0);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const glowTimerRef = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  const activeIndex = useMemo(
    () => (activeKey ? items.findIndex((item) => item.key === activeKey) : -1),
    [activeKey, items],
  );

  /*
   * 刻度列高度只看「当前有多少条」。首帧就能算出来，不必等测量，
   * 避免先渲染一列很高的刻度再跳回来。
   */
  const trackHeight = useMemo(
    () => computeRailTrackHeight(items.length, viewportHeight),
    [items.length, viewportHeight],
  );

  /*
   * 等距布局：每根刻度的顶端与中心 Y。
   * 间距严格等于 轨道高度 / 条数，条数变化时整体等比伸缩。
   */
  const layout = useMemo(() => {
    const count = items.length;
    if (count === 0 || trackHeight <= 0) {
      return { slot: 0, tops: [] as number[], centers: [] as number[] };
    }
    const slot = trackHeight / count;
    const tops: number[] = [];
    const centers: number[] = [];
    for (let i = 0; i < count; i += 1) {
      tops.push(i * slot);
      centers.push((i + 0.5) * slot);
    }
    return { slot, tops, centers };
  }, [items.length, trackHeight]);

  /** 刻度列在容器内的顶端偏移：竖直居中 */
  const trackTop = Math.max(0, Math.round((viewportHeight - trackHeight) / 2));

  /*
   * 面板高度：内容高度与上限取小。
   *
   * 上限除了固定值和视口比例，还要受「刻度列上下可用空间」约束 —— 面板是以
   * 悬停刻度为中心展开的，若比可用空间还高，贴到容器边缘后就会被夹住，
   * 中心对不上刻度，看起来就是错位。按刻度列的首尾刻度留出安全边距反推，
   * 得到的上限对整列刻度都成立，面板高度也因此稳定，不会边走边变。
   */
  const panelHeight = useMemo(() => {
    const content = items.length * PANEL_ROW_HEIGHT + PANEL_PADDING * 2;
    let max = PANEL_MAX_HEIGHT;
    if (viewportHeight > 0) {
      max = Math.min(
        max,
        Math.max(180, viewportHeight * 0.58),
        Math.max(120, viewportHeight - PANEL_EDGE_MARGIN * 2),
      );
      const first = layout.centers[0];
      const last = layout.centers[layout.centers.length - 1];
      if (first !== undefined && last !== undefined) {
        const available =
          2 *
          Math.min(
            trackTop + first - PANEL_EDGE_MARGIN,
            viewportHeight - (trackTop + last) - PANEL_EDGE_MARGIN,
          );
        // 太矮就没有列表的意义了，留一个下限；极端窗口下宁可轻微夹取
        if (available > 0) max = Math.min(max, Math.max(168, available));
      }
    }
    return Math.round(Math.min(content, max));
  }, [items.length, layout.centers, trackTop, viewportHeight]);

  /*
   * 面板位置与内部滚动一次算清：目标是「被悬停的那一行，与它对应的刻度同高」。
   *
   * 先按行高推出这一行滚到哪儿（首尾会被 scrollTop 的上下界夹住），
   * 再拿「这一行在面板里的实际偏移」反推面板顶端 —— 于是不管是列表中间
   * 还是第一条 / 最后一条，弹窗里高亮的那一行都齐着刻度，不会被夹得错位。
   *
   * 全部用常量推导，不读 DOM：面板高度是内联写死的，读与不读结果一样，
   * 但省掉一次「先渲染、再测量、再纠正」的中间帧。
   */
  const panelMetrics = useMemo(() => {
    const innerHeight = Math.max(0, panelHeight - 2); // 去掉 1px 描边
    const contentHeight = items.length * PANEL_ROW_HEIGHT + PANEL_PADDING * 2;
    const maxScroll = Math.max(0, contentHeight - innerHeight);
    const target =
      hoverIndex ?? (activeIndex >= 0 ? activeIndex : 0);
    const rowCenter =
      PANEL_PADDING + target * PANEL_ROW_HEIGHT + PANEL_ROW_HEIGHT / 2;
    const scrollTop = Math.round(
      clamp(rowCenter - innerHeight / 2, 0, maxScroll),
    );
    if (viewportHeight <= 0) return { scrollTop, top: 0, target };
    const tickCenter =
      trackTop + (layout.centers[target] ?? trackHeight / 2);
    const maxTop = Math.max(
      PANEL_EDGE_MARGIN,
      viewportHeight - panelHeight - PANEL_EDGE_MARGIN,
    );
    return {
      scrollTop,
      target,
      top: Math.round(
        clamp(
          tickCenter - (rowCenter - scrollTop),
          PANEL_EDGE_MARGIN,
          maxTop,
        ),
      ),
    };
  }, [
    activeIndex,
    hoverIndex,
    items.length,
    layout.centers,
    panelHeight,
    trackHeight,
    trackTop,
    viewportHeight,
  ]);

  /*
   * 只量消息区可视高度：刻度列与面板的尺寸都要跟着窗口走。
   * 刻度间距本身是等距的，不需要逐条消息测量高度。
   */
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let frame = 0;

    const measure = () => {
      frame = 0;
      setViewportHeight((previous) =>
        previous === viewport.clientHeight ? previous : viewport.clientHeight,
      );
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(measure);
    };

    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(viewport);
    window.addEventListener("resize", schedule);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [viewportRef]);

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);
  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearGlowTimer = useCallback(() => {
    if (glowTimerRef.current !== null) {
      window.clearTimeout(glowTimerRef.current);
      glowTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearOpenTimer();
    if (closeTimerRef.current !== null) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      // 只收起、不清 hoverIndex：清掉会让面板在淡出途中跳回中间。
      // 刻度列的高亮由 glowIndex 单独管，收起和熄灯互不影响。
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, [clearOpenTimer]);

  const handleTickEnter = useCallback(
    (index: number) => {
      clearCloseTimer();
      clearGlowTimer();
      setHoverIndex(index);
      // 鼠标一贴上刻度就点亮刻度列，不等面板的 70ms 展开延迟
      setGlowIndex(index);
      if (open) return;
      if (openTimerRef.current !== null) return;
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        setOpen(true);
      }, OPEN_DELAY_MS);
    },
    [clearCloseTimer, clearGlowTimer, open],
  );

  /**
   * 离开一根刻度：刻度列的高亮稍后熄灭（GLOW_FADE_MS），面板按 160ms 缓冲收起。
   * 亮灯延迟一点，是为了鼠标在相邻刻度之间横着扫过去时高亮不断续、不闪。
   */
  const handleTickLeave = useCallback(() => {
    scheduleClose();
    if (glowTimerRef.current !== null) return;
    glowTimerRef.current = window.setTimeout(() => {
      glowTimerRef.current = null;
      setGlowIndex(null);
    }, GLOW_FADE_MS);
  }, [scheduleClose]);

  useEffect(
    () => () => {
      clearOpenTimer();
      clearCloseTimer();
      clearGlowTimer();
    },
    [clearCloseTimer, clearGlowTimer, clearOpenTimer],
  );

  // 跟着滚动更新「当前这一条」。用 rAF 合并，滚动再快也只算一次。
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let frame = 0;

    const sync = () => {
      frame = 0;
      const viewportTop = viewport.getBoundingClientRect().top;
      const line = viewportTop + viewport.clientHeight * ACTIVE_LINE_RATIO;
      let current: string | null = null;
      for (const row of viewport.querySelectorAll<HTMLElement>(
        "[data-message-row]",
      )) {
        if (row.getBoundingClientRect().bottom <= line) continue;
        current = row.dataset.messageRow ?? null;
        break;
      }
      setActiveKey((previous) => (previous === current ? previous : current));
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(sync);
    };

    sync();
    viewport.addEventListener("scroll", schedule, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(viewport);
    if (viewport.firstElementChild) observer?.observe(viewport.firstElementChild);

    return () => {
      viewport.removeEventListener("scroll", schedule);
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [items, viewportRef]);

  /*
   * 把面板内部滚到「高亮那一行」。位置和滚动量都由 panelMetrics 一起算好，
   * 这里只负责写入；用 layout effect 在绘制前落地，不会看到滚动跳动。
   */
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    panel.scrollTop = panelMetrics.scrollTop;
  }, [open, panelMetrics]);

  /*
   * 热区是滚动容器的兄弟节点，鼠标停在这里时滚轮不会落到消息区。
   * 把滚轮转发给消息区（面板自身可滚动且指针在面板内时除外），
   * 免得「光标靠在右边就滚不动」。
   */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const onWheel = (event: WheelEvent) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const panel = panelRef.current;
      if (
        open &&
        panel &&
        event.target instanceof Node &&
        panel.contains(event.target) &&
        panel.scrollHeight > panel.clientHeight + 1
      ) {
        return;
      }
      event.preventDefault();
      viewport.scrollTop += event.deltaY;
    };
    rail.addEventListener("wheel", onWheel, { passive: false });
    return () => rail.removeEventListener("wheel", onWheel);
  }, [open, viewportRef]);

  const jumpTo = useCallback(
    (key: string) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const row = findRow(viewport, key);
      if (!row) return;
      const viewportRect = viewport.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      const offset = rowRect.top - viewportRect.top;
      // 短消息居中更符合「跳过去看这一条」的预期；长消息顶对齐，留出往下读的余地
      const target =
        rowRect.height < viewport.clientHeight * 0.65
          ? viewport.scrollTop +
            offset -
            (viewport.clientHeight - rowRect.height) / 2
          : viewport.scrollTop + offset - 16;
      const maxTop = viewport.scrollHeight - viewport.clientHeight;
      viewport.scrollTo({
        top: Math.max(0, Math.min(maxTop, target)),
        behavior: "smooth",
      });
      onJump?.(key);
      // 点完就收起：跳过去是为了读，面板不该继续挡着消息
      clearOpenTimer();
      clearCloseTimer();
      setOpen(false);
    },
    [clearCloseTimer, clearOpenTimer, onJump, viewportRef],
  );

  if (items.length === 0) return null;

  return (
    <div
      ref={railRef}
      className="dialogue-rail absolute inset-y-0 z-40"
      role="navigation"
      aria-label="消息目录"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          setHoverIndex(null);
        }
      }}
    >
      {/* 刻度列：等距排列，一根刻度一个命中区（横线只是里面的那根短杆） */}
      <div
        className="dialogue-rail-track"
        data-engaged={open || glowIndex !== null ? "true" : "false"}
        style={
          {
            top: trackTop,
            height: trackHeight,
            "--rail-unit": `${layout.slot}px`,
          } as CSSProperties
        }
      >
        {items.map((item, index) => {
          const current = index === activeIndex;
          /*
           * 悬停联动：以光标下那根为 0，上下逐级递减。
           * 当前阅读位单独用一套强调样式，不参与衰减，否则会被拉得忽长忽短。
           *
           * 中心取「光标下那根」而不是「已展开那根」：鼠标贴上刻度的那一帧亮灯，
           * 面板晚 70ms 才淡入，先有刻度列的反应，再有面板。
           */
          const center = open ? hoverIndex : glowIndex;
          const distance = center !== null ? Math.abs(index - center) : null;
          const proximity =
            distance !== null &&
            distance <= PROXIMITY_RANGE &&
            (distance === 0 || index !== activeIndex)
              ? distance
              : undefined;
          return (
            <button
              key={item.key}
              type="button"
              tabIndex={-1}
              data-current={current ? "true" : undefined}
              data-proximity={proximity}
              className="dialogue-rail-tick"
              style={
                {
                  top: `${layout.tops[index] ?? 0}px`,
                  height: `${Math.max(layout.slot, 2)}px`,
                } as CSSProperties
              }
              onMouseEnter={() => handleTickEnter(index)}
              onMouseLeave={handleTickLeave}
              onClick={() => jumpTo(item.key)}
              title={item.label}
              aria-label={item.label}
            >
              <span className="dialogue-rail-dash" />
            </button>
          );
        })}
      </div>

      {/*
        摘要面板：独立浮层，贴在刻度列左侧。位置由悬停刻度的中心算出来，
        常驻 DOM + 双向过渡，展开/收起都不会突跳。
      */}
      <div
        ref={panelRef}
        data-open={open ? "true" : "false"}
        style={{ top: `${panelMetrics.top}px`, height: `${panelHeight}px` }}
        className="dialogue-rail-panel"
        onMouseEnter={clearCloseTimer}
        onMouseLeave={scheduleClose}
      >
        {items.map((item, index) => {
          const current = index === activeIndex;
          return (
            <button
              key={item.key}
              type="button"
              tabIndex={-1}
              data-row-index={index}
              data-current={current ? "true" : undefined}
              data-preview={open && index === hoverIndex ? "true" : undefined}
              className="dialogue-rail-entry"
              onClick={() => jumpTo(item.key)}
              title={item.label}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
