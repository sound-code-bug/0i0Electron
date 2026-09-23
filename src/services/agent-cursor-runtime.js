(() => {
  const GLOBAL_KEY = "__AGENT_VISIBLE_CURSOR__";
  if (window[GLOBAL_KEY]?.root?.isConnected) return;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const finite = (value, fallback) =>
    Number.isFinite(value) ? value : fallback;

  const host = document.createElement("div");
  host.setAttribute("data-agent-visible-cursor", "");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = [
    "all: initial",
    "position: fixed",
    "inset: 0",
    "z-index: 2147483647",
    "pointer-events: none",
    "contain: strict",
    "display: block",
  ].join(";");

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
      }

      .stage {
        position: fixed;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
      }

      .cursor {
        position: absolute;
        left: 0;
        top: 0;
        width: 28px;
        height: 32px;
        transform: translate3d(-100px, -100px, 0);
        transform-origin: 4px 2px;
        will-change: transform;
        opacity: 0.9;
        transition: opacity 140ms ease, filter 140ms ease, scale 140ms ease;
        filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.32));
      }

      .cursor[data-state="active"],
      .cursor[data-state="typing"] {
        opacity: 1;
      }

      .cursor[data-state="click"] {
        opacity: 1;
        scale: 0.88;
      }

      .cursor[data-state="error"] {
        opacity: 1;
        filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.75));
      }

      .pointer {
        position: absolute;
        inset: 0;
        display: block;
      }

      .halo {
        position: absolute;
        width: 11px;
        height: 11px;
        left: 15px;
        top: 18px;
        border: 2px solid rgba(255, 255, 255, 0.94);
        border-radius: 999px;
        background: #2563eb;
        box-shadow:
          0 0 0 2px rgba(37, 99, 235, 0.28),
          0 2px 8px rgba(0, 0, 0, 0.28);
        opacity: 0.78;
        transition: opacity 140ms ease, background 140ms ease, scale 140ms ease;
      }

      .cursor[data-state="active"] .halo,
      .cursor[data-state="typing"] .halo,
      .cursor[data-state="click"] .halo {
        opacity: 1;
      }

      .cursor[data-state="click"] .halo {
        scale: 1.15;
      }

      .cursor[data-state="error"] .halo {
        background: #ef4444;
        box-shadow:
          0 0 0 2px rgba(239, 68, 68, 0.28),
          0 2px 8px rgba(0, 0, 0, 0.28);
      }

      .ring {
        position: absolute;
        border: 2px solid #2563eb;
        border-radius: 8px;
        background: rgba(37, 99, 235, 0.08);
        box-shadow:
          0 0 0 1px rgba(255, 255, 255, 0.72) inset,
          0 0 0 4px rgba(37, 99, 235, 0.13);
        opacity: 0;
        transform: scale(0.98);
        transition: opacity 110ms ease, transform 110ms ease;
        will-change: left, top, width, height, opacity;
      }

      .ring[data-visible="true"] {
        opacity: 1;
        transform: scale(1);
      }

      .pulse {
        position: absolute;
        width: 24px;
        height: 24px;
        left: 9px;
        top: 13px;
        border: 2px solid #60a5fa;
        border-radius: 999px;
        opacity: 0;
        transform: translate(-50%, -50%) scale(0.35);
      }

      .pulse[data-on="true"] {
        animation: agent-cursor-pulse 360ms ease-out;
      }

      @keyframes agent-cursor-pulse {
        0% {
          opacity: 0.95;
          transform: translate(-50%, -50%) scale(0.4);
        }
        100% {
          opacity: 0;
          transform: translate(-50%, -50%) scale(2.35);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .cursor,
        .halo,
        .ring {
          transition-duration: 1ms !important;
        }
      }
    </style>
    <div class="stage" part="stage">
      <div class="ring" data-visible="false"></div>
      <div class="cursor" data-state="idle">
        <svg class="pointer" viewBox="0 0 28 32" aria-hidden="true">
          <path
            d="M5 3.4 23.1 19.7l-8.7.8-4.2 8.1L5 3.4Z"
            fill="#111827"
            stroke="#fff"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
        </svg>
        <span class="halo"></span>
        <span class="pulse"></span>
      </div>
    </div>
  `;

  const cursor = shadow.querySelector(".cursor");
  const ring = shadow.querySelector(".ring");
  const pulse = shadow.querySelector(".pulse");

  document.documentElement.appendChild(host);

  let x = Math.max(64, innerWidth - 96);
  let y = 84;
  let stateName = "idle";
  let animation = null;
  let resolveAnimation = null;
  let destroyed = false;
  let actionGeneration = 0;

  const paint = () => {
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  const finishAnimation = (cancelled) => {
    if (!resolveAnimation) return;
    const resolve = resolveAnimation;
    resolveAnimation = null;
    resolve({ ok: !cancelled, cancelled: Boolean(cancelled), x, y });
  };

  const normalizePoints = (points) => {
    if (!Array.isArray(points) || points.length === 0) {
      return [{ x, y }];
    }

    const normalized = points
      .map((point) => ({
        x: clamp(finite(Number(point?.x), x), 0, innerWidth),
        y: clamp(finite(Number(point?.y), y), 0, innerHeight),
      }))
      .filter(
        (point, index, list) =>
          index === 0 ||
          point.x !== list[index - 1].x ||
          point.y !== list[index - 1].y,
      );

    if (normalized[0].x !== x || normalized[0].y !== y) {
      normalized.unshift({ x, y });
    }
    return normalized;
  };

  const pathDistance = (points) => {
    let distance = 0;
    for (let index = 1; index < points.length; index += 1) {
      distance += Math.hypot(
        points[index].x - points[index - 1].x,
        points[index].y - points[index - 1].y,
      );
    }
    return distance;
  };

  const movePath = (points, options = {}) => {
    if (destroyed || !host.isConnected) {
      return Promise.resolve({ ok: false, cancelled: true, x, y });
    }

    const route = normalizePoints(points);
    const distance = pathDistance(route);
    if (distance < 0.5) {
      x = route[route.length - 1].x;
      y = route[route.length - 1].y;
      paint();
      return Promise.resolve({ ok: true, cancelled: false, x, y });
    }

    if (animation) {
      const previous = animation;
      animation = null;
      previous.onfinish = null;
      previous.oncancel = null;
      previous.cancel();
      finishAnimation(true);
    }

    const pixelsPerSecond = clamp(
      finite(Number(options.pixelsPerSecond), 2600),
      900,
      3600,
    );
    const minDuration = clamp(
      finite(Number(options.minDuration), 90),
      60,
      180,
    );
    const maxDuration = clamp(
      finite(Number(options.maxDuration), 260),
      minDuration,
      360,
    );
    const duration = clamp(
      (distance / pixelsPerSecond) * 1000,
      minDuration,
      maxDuration,
    );
    const easing =
      typeof options.easing === "string"
        ? options.easing
        : "cubic-bezier(0.22, 0.78, 0.22, 1)";

    const generation = ++actionGeneration;
    const keyframes = route.map((point, index) => ({
      transform: `translate3d(${point.x}px, ${point.y}px, 0)`,
      offset: route.length === 1 ? 1 : index / (route.length - 1),
    }));
    const finalPoint = route[route.length - 1];

    if (typeof cursor.animate === "function") {
      return new Promise((resolve) => {
        resolveAnimation = resolve;
        animation = cursor.animate(keyframes, {
          duration,
          easing,
          fill: "forwards",
        });
        animation.onfinish = () => {
          animation = null;
          x = finalPoint.x;
          y = finalPoint.y;
          paint();
          finishAnimation(false);
        };
        animation.oncancel = () => {
          const cancelled = generation !== actionGeneration;
          animation = null;
          if (cancelled) finishAnimation(true);
        };
      });
    }

    return new Promise((resolve) => {
      resolveAnimation = resolve;
      const startX = x;
      const startY = y;
      const startedAt = performance.now();

      const tick = (now) => {
        if (generation !== actionGeneration || destroyed) {
          finishAnimation(true);
          return;
        }

        const progress = clamp((now - startedAt) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        x = startX + (finalPoint.x - startX) * eased;
        y = startY + (finalPoint.y - startY) * eased;
        paint();

        if (progress < 1) {
          animation = requestAnimationFrame(tick);
          return;
        }

        animation = null;
        x = finalPoint.x;
        y = finalPoint.y;
        paint();
        finishAnimation(false);
      };

      animation = requestAnimationFrame(tick);
    });
  };

  const setState = (nextState) => {
    const allowed = new Set(["idle", "active", "click", "typing", "error"]);
    stateName = allowed.has(nextState) ? nextState : "idle";
    cursor.setAttribute("data-state", stateName);
  };

  const pulseOnce = () => {
    pulse.removeAttribute("data-on");
    void pulse.offsetWidth;
    pulse.setAttribute("data-on", "true");
    window.setTimeout(() => pulse.removeAttribute("data-on"), 320);
  };

  const showTarget = (rect) => {
    if (!rect) return;
    const pad = 5;
    ring.style.left = `${clamp(rect.left - pad, 0, innerWidth)}px`;
    ring.style.top = `${clamp(rect.top - pad, 0, innerHeight)}px`;
    ring.style.width = `${Math.max(0, rect.width + pad * 2)}px`;
    ring.style.height = `${Math.max(0, rect.height + pad * 2)}px`;
    ring.setAttribute("data-visible", "true");
  };

  const hideTarget = () => {
    ring.setAttribute("data-visible", "false");
  };

  const cancel = () => {
    actionGeneration += 1;
    if (animation) {
      const previous = animation;
      animation = null;
      previous.onfinish = null;
      previous.oncancel = null;
      previous.cancel();
    }
    finishAnimation(true);
    hideTarget();
    setState("idle");
    paint();
  };

  const handleViewportChange = () => {
    x = clamp(x, 0, innerWidth);
    y = clamp(y, 0, innerHeight);
    paint();
  };

  const seedPosition = (point) => {
    x = clamp(finite(Number(point?.x), x), 0, innerWidth);
    y = clamp(finite(Number(point?.y), y), 0, innerHeight);
    paint();
    return { x, y };
  };

  const destroy = () => {
    destroyed = true;
    cancel();
    window.removeEventListener("resize", handleViewportChange);
    window.removeEventListener("visualviewport", handleViewportChange);
    host.remove();
    if (window[GLOBAL_KEY] === api) delete window[GLOBAL_KEY];
  };

  const ensure = () => {
    if (destroyed) return false;
    if (!host.isConnected) document.documentElement.appendChild(host);
    paint();
    return true;
  };

  window.addEventListener("resize", handleViewportChange, { passive: true });
  window.addEventListener("visualviewport", handleViewportChange, {
    passive: true,
  });

  const api = {
    root: host,
    ensure,
    seedPosition,
    get visible() {
      return host.isConnected;
    },
    get state() {
      return stateName;
    },
    get position() {
      return { x, y };
    },
    moveTo(point, options = {}) {
      return movePath(point ? [point] : [], options);
    },
    movePath,
    setState,
    pulse: pulseOnce,
    showTarget,
    hideTarget,
    cancel,
    destroy,
  };

  window[GLOBAL_KEY] = api;
  paint();
})();
