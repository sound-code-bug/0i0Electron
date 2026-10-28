import{i as e}from"./request-BbECdDa9.js";import{n as t}from"./client-characters-BcPvdk4E.js";import{l as n,n as r,o as i,r as a}from"./local-voice-DNy-kh8B.js";import{a as o,n as s,o as c}from"./interaction-tools-CJGQ74O8.js";import{n as ee,r as l}from"./notificationStore-DwsldGe7.js";function u(t){return e(`/client/proactive/ack-batch`,{conversation_id:t},{skipErrorToast:!0})}function d(t,n){return e(`/client/proactive/send`,{conversation_id:t,content:n})}var f=[{type:`function`,function:{name:`desktop_list_roots`,description:`列出本机可用的盘符，并返回 C 盘允许访问的用户目录。C 盘只开放当前用户的桌面、图片、文档、下载、视频和音乐；D 盘及其他本地盘可用。用户没有给出具体路径、需要先确认数据位置时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_system_info`,description:`读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长。不会读取 C 盘文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_now_playing`,description:`读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_write_file`,description:`在用户电脑上写入或新建一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。支持绝对路径（如 H:\\项目\\file.txt）和相对路径（相对桌面目录）。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang="zh-CN">、<head><meta charset="UTF-8"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style="color: red;">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径（带扩展名）。可以是桌面、图片、文档、下载、视频、音乐，或其他非 C 盘路径；禁止 Windows、Program Files、AppData、ProgramData 等系统目录。相对路径以桌面为基准。`},content:{type:`string`,description:`文件完整内容，原样写入`}},required:[`path`,`content`]}}},{type:`function`,function:{name:`desktop_read_file`,description:`读取用户电脑上某个文本文件的内容。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径。可以读取桌面、图片、文档、下载、视频、音乐，或其他非 C 盘文件；系统目录永久禁止。相对路径以桌面为基准。`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_parse_document`,description:`解析用户本地的 CSV、JSON、Markdown 或文本文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问桌面、图片、文档、下载、视频、音乐和其他非 C 盘目录；系统目录永久禁止。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_list_dir`,description:`列出用户电脑上允许目录中的文件与子目录。C 盘只允许桌面、图片、文档、下载、视频和音乐；系统目录永久禁止。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\AI剧情对话；留空表示桌面`}},required:[]}}}];function te(){return typeof window>`u`||!window.desktopTools?[]:f}function ne(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function re(e){let t;try{let n=window.desktopTools;t=n?await n.tool(e.name,ne(e.arguments)):{ok:!1,error:`桌面工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var p={controller:`idle`,busy:!1,generation:0,label:`浏览器待命`,updatedAt:Date.now()},ie=new Set;function m(e){p={...p,...e,updatedAt:Date.now()};for(let e of ie)e()}function h(){return{code:`BROWSER_USER_CONTROL`,message:`浏览器控制权正在切换，请稍后重试。`}}function g(e=`浏览器已关闭`){return m({controller:`idle`,busy:!1,generation:p.generation+1,label:e}),p}function _(e){if(p.controller===`user`)return{ok:!1,error:h()};if(p.busy)return{ok:!1,error:{code:`BROWSER_AGENT_BUSY`,message:`浏览器正在执行上一步操作，请等待完成后再试。`}};p.controller!==`agent`&&(p={...p,controller:`agent`,generation:p.generation+1});let t=p.generation;return m({busy:!0,label:e}),{ok:!0,generation:t}}function v(e){return p.controller===`agent`&&p.generation===e}function y(e,t=`等待下一步指令`){v(e)&&m({busy:!1,label:t})}var b=`(() => {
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
  shadow.innerHTML = \`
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
  \`;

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
    cursor.style.transform = \`translate3d(\${x}px, \${y}px, 0)\`;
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
      transform: \`translate3d(\${point.x}px, \${point.y}px, 0)\`,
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
    ring.style.left = \`\${clamp(rect.left - pad, 0, innerWidth)}px\`;
    ring.style.top = \`\${clamp(rect.top - pad, 0, innerHeight)}px\`;
    ring.style.width = \`\${Math.max(0, rect.width + pad * 2)}px\`;
    ring.style.height = \`\${Math.max(0, rect.height + pad * 2)}px\`;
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
`,x=`(() => {
  const cursor = window.__AGENT_VISIBLE_CURSOR__
  if (!cursor) return JSON.stringify({ ok: true, data: { cancelled: false } })
  cursor.cancel()
  return JSON.stringify({ ok: true, data: { cancelled: true, position: cursor.position } })
})()`,S=`JSON.stringify({
  ok: false,
  error: 'Browser cursor runtime is not installed. Open or reload the page first.'
})`;function C(){return String.raw`
    const before = el.getBoundingClientRect()
    const needsScroll =
      before.top < 72 ||
      before.bottom > window.innerHeight - 36 ||
      before.left < 28 ||
      before.right > window.innerWidth - 28

    if (needsScroll) {
      try {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
      } catch {
        el.scrollIntoView()
      }
      await __sleep(180)
    }

    const rect = el.getBoundingClientRect()
    const point = {
      x: Math.max(12, Math.min(window.innerWidth - 12, rect.left + rect.width / 2)),
      y: Math.max(12, Math.min(window.innerHeight - 12, rect.top + rect.height / 2)),
    }
    const from = cursor.position
    const distance = Math.hypot(point.x - from.x, point.y - from.y)
    const control = {
      x: from.x + (point.x - from.x) * 0.58,
      y: from.y + (point.y - from.y) * 0.58 - Math.min(42, distance * 0.08),
    }

    cursor.showTarget(rect)
    const motion = await cursor.movePath([from, control, point], {
      pixelsPerSecond: 2800,
      minDuration: 90,
      maxDuration: 260,
    })
    if (motion.cancelled) return JSON.stringify({ ok: false, cancelled: true })
  `}function ae(e,t){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${S}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${C()}

      cursor.setState('click')
      await __sleep(28)
      __dispatchPointer(el, 'pointerdown', point.x, point.y)
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* Ignore focus failures for non-focusable targets. */
      }
      cursor.pulse()
      if (typeof el.click === 'function') el.click()
      else el.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: point.x,
        clientY: point.y,
      }))
      __dispatchPointer(el, 'pointerup', point.x, point.y)
      await __sleep(45)

      const text = (el.innerText || el.value || el.getAttribute('aria-label') || '')
        .toString().replace(/\\s+/g, ' ').trim().slice(0, ${t})
      return JSON.stringify({ ok: true, data: { tag: el.tagName.toLowerCase(), text } })
    } finally {
      cursor.hideTarget()
      cursor.setState('idle')
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }

  function __dispatchPointer(element, type, x, y) {
    const pointerInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerdown' ? 1 : 0,
      pointerId: 1,
      pointerType: 'mouse',
    }
    const mouseInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerdown' ? 1 : 0,
    }
    try {
      element.dispatchEvent(new PointerEvent(type, pointerInit))
    } catch {
      /* PointerEvent may be unavailable on unusual pages. */
    }
    element.dispatchEvent(new MouseEvent(
      type === 'pointerdown' ? 'mousedown' : 'mouseup',
      mouseInit,
    ))
  }
})()`}function oe(e,t,n=!1){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${S}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${C()}

      cursor.setState('typing')
      await __sleep(28)
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* React/Vue controlled inputs still receive the value setter below. */
      }
      const isTextInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      const isContentEditable =
        el.isContentEditable || el.getAttribute('contenteditable') === 'true'
      if (!isTextInput && !isContentEditable) {
        return JSON.stringify({ ok: false, error: 'Target is not a text input, textarea, or contenteditable element.' })
      }

      const characters = Array.from(${JSON.stringify(t)})
      if (isTextInput) {
        const chunkSize = Math.max(1, Math.ceil(characters.length / 24))
        const delay = characters.length <= 24 ? 18 : 10
        const prototype =
          el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
        const setter = descriptor && descriptor.set
        let value = ''

        for (let index = 0; index < characters.length; index += chunkSize) {
          const piece = characters.slice(index, index + chunkSize).join('')
          value += piece
          if (setter) setter.call(el, value)
          else el.value = value
          try {
            el.dispatchEvent(new InputEvent('input', {
              bubbles: true,
              composed: true,
              inputType: 'insertText',
              data: piece,
            }))
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
          }
          await __sleep(delay)
        }
      } else {
        const value = characters.join('')
        if (typeof document.execCommand === 'function') {
          document.execCommand('selectAll', false)
          document.execCommand('delete', false)
          document.execCommand('insertText', false, value)
        }
        if ((el.textContent || '') !== value) el.textContent = value
        try {
          el.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: value,
          }))
        } catch {
          el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
        }
      }

      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
      if (${n?`true`:`false`}) {
        const keyboardInit = {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
        }
        el.dispatchEvent(new KeyboardEvent('keydown', keyboardInit))
        el.dispatchEvent(new KeyboardEvent('keypress', keyboardInit))
        el.dispatchEvent(new KeyboardEvent('keyup', keyboardInit))
        await __sleep(50)
      }

      return JSON.stringify({
        ok: true,
        data: {
          tag: el.tagName.toLowerCase(),
          length: characters.length,
          editable: isContentEditable,
          submitted: ${n?`true`:`false`},
        },
      })
    } finally {
      cursor.hideTarget()
      cursor.setState('idle')
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }
})()`}var w=`a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]`,se=6e3,T=64,ce=120,le=160;function ue(){return`(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${w}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${ce}) break
    const el = nodes[i]
    if (seen.has(el)) continue
    seen.add(el)
    const style = window.getComputedStyle(el)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number(style.opacity) === 0 ||
      el.getClientRects().length === 0
    ) continue
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '')
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${T})
    const tag = el.tagName.toLowerCase()
    // Feed images often render duplicate blank anchors. Keep icon buttons with an
    // accessible label, but drop empty decorative links to shrink the model context.
    if (!text && tag === 'a') continue

    const info = { index: i, tag }
    if (text) info.text = text
    if (tag === 'input' && el.type) info.type = el.type
    if (el.placeholder) info.placeholder = el.placeholder
    if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      info.editable = true
    }
    const role = el.getAttribute('role')
    if (role) info.role = role
    if (tag === 'a' && el.href) {
      let href = el.href
      try {
        const parsed = new URL(el.href, location.href)
        for (const key of [
          'xsec_token',
          'xsec_source',
          'source',
          'channel_type',
          'parent_page_channel_type',
          'track_id',
        ]) {
          parsed.searchParams.delete(key)
        }
        href = parsed.origin + parsed.pathname
        const query = parsed.searchParams.toString()
        if (query) href += '?' + query
      } catch {
        /* Keep the raw href for unusual link formats. */
      }
      info.href = href.slice(0, ${le})
    }
    items.push(info)
  }
  return JSON.stringify({
    ok: true,
    data: {
      url: location.href.slice(0, 300),
      title: document.title.slice(0, 160),
      items,
    },
  })
})()`}function E(e){return e.selector?`document.querySelector(${JSON.stringify(e.selector)})`:e.text?`Array.from(document.querySelectorAll('${w}')).find((el) => {
      const style = window.getComputedStyle(el)
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) === 0 ||
        el.getClientRects().length === 0 ||
        el.disabled
      ) return false
      const label = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.placeholder || '')
        .toString().replace(/\\s+/g, ' ').trim()
      return label === ${JSON.stringify(e.text)} || label.includes(${JSON.stringify(e.text)})
    })`:`Array.from(document.querySelectorAll('${w}'))[${typeof e.index==`number`?e.index:0}]`}function D(e){return ae(E(e),T)}function O(e,t,n=!1){return oe(E(e),t,n)}function k(){return`(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${se}) },
  })
})()`}function A(e){return`(() => {
  try {
    const __r = eval(${JSON.stringify(e)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`}function j(e){return`(() => { ${e===`back`?`history.back()`:e===`forward`?`history.forward()`:`location.reload()`}; return JSON.stringify({ ok: true, data: { action: '${e}' } }) })()`}var M=[{type:`function`,function:{name:`open_webpage`,description:`在侧边栏浏览器中打开一个明确的网页地址或本地文件（所有浏览器操作的前置步骤）。当用户指定具体站点或平台并要求在站内寻找内容时，必须先用本工具打开对应站点首页，再调用 browser_snapshot、browser_type、browser_click、browser_read 完成站内搜索，禁止把站内任务降级为 browser_search。用户给出明确 URL 或本地文件路径时也使用本工具。参数 url 支持 http://、https:// 和本机文件路径；打开后可用 browser_snapshot → browser_click/browser_type → browser_read 等工具链操作页面。必须实际调用工具，不能只用文字声称已打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）`}},required:[`url`]}}},{type:`function`,function:{name:`browser_search`,description:`打开搜索结果页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用本工具。用户没有指定站点时执行全网搜索；用户指定小红书、知乎、百度、哔哩哔哩等具体站点时，必须把站点地址或域名传入 site_url 执行站内搜索，不要调用 open_webpage 后再手工点搜索框。执行后必须继续用 browser_snapshot / browser_read 阅读真实结果，再基于结果回答；不能只回复搜索结果或编造网页内容。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要搜索的关键词，例如“AI 短剧 教程”`},site_url:{type:`string`,description:`站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。`}},required:[`query`]}}},{type:`function`,function:{name:`browser_snapshot`,description:`获取当前浏览器页面的可交互元素快照（按钮/链接/输入框等，含 index 索引）。必须先调用 open_webpage 打开页面后才能使用。执行 browser_click / browser_type 前必须先调用本工具获取元素索引。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_read`,description:`读取当前浏览器页面的内容：标题、URL、meta 描述与正文文本（截断）。用于了解页面里有什么，例如搜索结果、文章内容、表单字段。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_click`,description:`点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器，例如 "#search-btn" 或 ".nav a"`},text:{type:`string`,description:`按钮或链接上的可见文字，例如“搜索”“评论”“发布”`}},required:[]}}},{type:`function`,function:{name:`browser_type`,description:`在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器（与 index 二选一，优先 index）`},text:{type:`string`,description:`要输入的文本内容`},submit:{type:`boolean`,description:`输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。`}},required:[`text`]}}},{type:`function`,function:{name:`browser_eval`,description:`在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或执行高级操作。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`JavaScript 表达式，例如 document.title`}},required:[`script`]}}},{type:`function`,function:{name:`browser_back`,description:`浏览器后退一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_forward`,description:`浏览器前进一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_reload`,description:`刷新当前页面。`,parameters:{type:`object`}}}],N=new Set(M.map(e=>e.function.name)),P=null;function F(){return P!==null||typeof window<`u`&&!!window.browserView}function I(e){P=e}var L=/(打开|进入|访问|浏览|看看|搜|查|找).{0,12}(网页|网站|网址|页面|浏览器|侧边栏|小红书|百度|谷歌|bing|淘宝|京东|教程|资料|攻略|新闻|视频)|(网页|网站|网址|浏览器|侧边栏|小红书|百度|谷歌).{0,8}(打开|进入|访问|搜|查|找|看看)|(搜|查|找).{0,12}(一下|一个|一下儿)?.{0,12}(教程|资料|攻略|新闻|网页|网站|内容)|https?:\/\/|\.(com|cn|net|org)\b/i;function R(e){return e?L.test(e):!1}function z(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function B(e){let t=(e||``).trim();t=t.replace(/^`+|`+$/g,``).trim();let n=t.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);return n&&(t=n[1].trim()),(t.startsWith(`"`)&&t.endsWith(`"`)||t.startsWith(`'`)&&t.endsWith(`'`)||t.startsWith(`“`)&&t.endsWith(`”`)||t.startsWith(`‘`)&&t.endsWith(`’`))&&(t=t.slice(1,-1).trim()),t=t.replace(/[，。！？；;、]+$/g,``).trim(),t?/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(t)?/^file:\/\/(?!\/)/i.test(t)?t.replace(/^file:\/\//i,`file:///`):t:/^[a-zA-Z]:[\\/]/.test(t)?`file:///`+t.replace(/\\/g,`/`):`http://${t}`:``}function V(e){return{ok:!1,error:{code:e.code,message:e.message}}}function H(){return V({code:`BROWSER_CONTROL_LOST`,message:`浏览器控制权已变更，本次操作已取消。`})}async function U(e,t,n){let r=P;if(!r)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let i=_(e);if(!i.ok)return V(i.error);try{let e=await r.evalJs(t,n);if(!v(i.generation))return H();if(typeof e==`string`)try{return JSON.parse(e)}catch{return e}return e}catch(e){return{ok:!1,error:{code:`BROWSER_EXEC_FAILED`,message:e instanceof Error?e.message:String(e)}}}finally{y(i.generation)}}function de(e){return`https://www.bing.com/search?q=${encodeURIComponent(e)}`}var fe={小红书:`https://www.xiaohongshu.com`,知乎:`https://www.zhihu.com`,百度:`https://www.baidu.com`,哔哩哔哩:`https://www.bilibili.com`,B站:`https://www.bilibili.com`};function pe(e){let t=e.trim();return t?B(fe[t]||t):``}function me(e,t){let n;try{n=new URL(e)}catch{return``}let r=n.hostname.toLowerCase().replace(/^www\./,``),i=encodeURIComponent(t);return r===`xiaohongshu.com`||r.endsWith(`.xiaohongshu.com`)?`https://www.xiaohongshu.com/search_result?keyword=${i}&source=web_search_result_notes`:r===`baidu.com`||r.endsWith(`.baidu.com`)?`https://www.baidu.com/s?wd=${i}`:r===`bing.com`||r.endsWith(`.bing.com`)?`https://www.bing.com/search?q=${i}`:r===`zhihu.com`||r.endsWith(`.zhihu.com`)?`https://www.zhihu.com/search?type=content&q=${i}`:r===`bilibili.com`||r.endsWith(`.bilibili.com`)?`https://search.bilibili.com/all?keyword=${i}`:``}function he(e){return`(() => {
  const value = ${JSON.stringify(e)}
  const candidates = Array.from(document.querySelectorAll(
    'input[type="search"],input[placeholder],input[aria-label],[contenteditable="true"],[role="searchbox"]',
  ))
  const el = candidates.find((candidate) => {
    const style = window.getComputedStyle(candidate)
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      Number(style.opacity) !== 0 &&
      candidate.getClientRects().length > 0 &&
      !candidate.disabled
    )
  })
  if (!el) {
    return JSON.stringify({ ok: false, error: '未找到可见的站内搜索框，请改用 browser_snapshot 后手动操作。' })
  }

  const isInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
  if (isInput) {
    const prototype =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
    const setter = descriptor && descriptor.set
    if (setter) setter.call(el, value)
    else el.value = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  } else {
    el.focus({ preventScroll: true })
    if (typeof document.execCommand === 'function') {
      document.execCommand('selectAll', false)
      document.execCommand('delete', false)
      document.execCommand('insertText', false, value)
    }
    if ((el.textContent || '') !== value) el.textContent = value
    try {
      el.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: value,
      }))
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    }
  }
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))

  window.setTimeout(() => {
    const keyboardInit = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
    }
    el.dispatchEvent(new KeyboardEvent('keydown', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keypress', keyboardInit))
    el.dispatchEvent(new KeyboardEvent('keyup', keyboardInit))
  }, 25)

  return JSON.stringify({
    ok: true,
    data: {
      submitted: true,
      placeholder: el.getAttribute('placeholder') || el.getAttribute('aria-label') || '',
    },
  })
})()`}async function ge(e){let t;try{let n=z(e.arguments);switch(e.name){case`open_webpage`:{let e=B(typeof n.url==`string`?n.url:``);if(!e){t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};break}if(!/^(https?|file):\/\//i.test(e)){t={ok:!1,error:`仅支持 http://、https:// 或 file:// 地址：`+e};break}if(!F()||!P?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法打开网页`};break}let r=_(`打开网页`);if(!r.ok){t=V(r.error);break}try{await P.sidebar(e),t={ok:!0,data:{mode:`sidebar`,url:e,message:`已在侧边栏浏览器中打开：`+e}}}finally{y(r.generation,`已打开网页`)}break}case`browser_search`:{let e=typeof n.query==`string`?n.query.trim():``,r=typeof n.site_url==`string`?n.site_url.trim():``;if(!e){t={ok:!1,error:`缺少搜索关键词 query`};break}let i=P;if(!F()||!i?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法搜索网页`};break}let a=r?pe(r):``;if(r&&!/^https?:\/\//i.test(a)){t={ok:!1,error:`site_url 必须是有效的 http:// 或 https:// 站点地址`};break}let o=a?me(a,e):``,s=o||a||de(e),c=_(a?`站内搜索`:`搜索网页`);if(!c.ok){t=V(c.error);break}try{if(await i.sidebar(s),a&&!o){let n=await i.evalJs(he(e),{waitForIdle:!1}),r=typeof n==`string`?JSON.parse(n):n&&typeof n==`object`?n:{};if(r.ok!==!0){t={ok:!1,error:typeof r.error==`string`?r.error:`站内搜索框提交失败`};break}await new Promise(e=>setTimeout(e,180)),t={ok:!0,data:{mode:`site`,query:e,site_url:a,message:`已在 ${a} 内搜索：${e}`}};break}t={ok:!0,data:{mode:a?`site`:`sidebar`,query:e,site_url:a||void 0,url:s,message:a?`已在站内搜索：${e}`:`已在侧边栏浏览器中搜索：${e}`}}}finally{y(c.generation,`已打开搜索结果`)}break}case`browser_snapshot`:t=await U(`分析页面元素`,ue(),{waitForIdle:!0});break;case`browser_read`:t=await U(`阅读页面内容`,k(),{waitForIdle:!0});break;case`browser_click`:t=await U(`点击页面元素`,D({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0,text:typeof n.text==`string`?n.text.trim():void 0}),{waitForIdle:!1});break;case`browser_type`:{let e=typeof n.text==`string`?n.text:``;if(!e){t={ok:!1,error:`缺少 text 参数`};break}let r=n.submit===!0;t=await U(`输入页面文本`,O({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0},e,r),{waitForIdle:!1});break}case`browser_eval`:{let e=typeof n.script==`string`?n.script:``;if(!e){t={ok:!1,error:`缺少 script 参数`};break}t=await U(`执行页面脚本`,A(e),{waitForIdle:!1});break}case`browser_back`:t=await U(`后退一页`,j(`back`));break;case`browser_forward`:t=await U(`前进一页`,j(`forward`));break;case`browser_reload`:t=await U(`刷新页面`,j(`reload`));break;default:t={ok:!1,error:`未知浏览器工具：`+e.name}}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}function _e(e,t){let n=z(t);switch(e){case`open_webpage`:return`打开网页：`+String(n.url??``);case`browser_search`:return`搜索网页：`+String(n.query??``);case`browser_snapshot`:return`分析页面元素`;case`browser_read`:return`阅读页面内容`;case`browser_click`:return`点击元素：`+String(n.text??n.selector??n.index??``);case`browser_type`:return n.submit===!0?`输入并提交文本`:`输入文本`;case`browser_eval`:return`执行脚本`;case`browser_back`:return`后退一页`;case`browser_forward`:return`前进一页`;case`browser_reload`:return`刷新页面`;default:return e}}var ve=[{type:`function`,function:{name:`terminal_exec`,description:`在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。Windows 命令由 cmd.exe 执行；需要执行 Python、Node.js、PowerShell 等脚本时，优先使用 python -c、node -e、powershell -NoProfile -Command 等内联形式。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。`},cwd:{type:`string`,description:`可选工作目录。应使用用户指定的项目或输出目录；省略时使用客户端应用目录。`}},required:[`command`]}}}];function ye(){return typeof window>`u`||!window.terminalTools?[]:ve}function be(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function xe(e){let t;try{let n=window.terminalTools;t=n?await n.tool(e.name,be(e.arguments)):{ok:!1,error:`终端工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Se=`app-settings`;function W(e){let t=e.route??``;return t.startsWith(`/dialogue`)||t.startsWith(`/chat/characters`)||t.startsWith(`/scenes`)?`dialogue`:t.startsWith(`/recharge`)?`recharge`:e.source.includes(`角色`)||e.source.includes(`创作`)||e.source.includes(`Agent`)?`agent`:`system`}function G(){try{let e=localStorage.getItem(Se),t=e?JSON.parse(e):{};return{notifications:t.notifications??!0,sound:t.sound??!1,storyPush:t.storyPush??!0,messagePreview:t.messagePreview??!0}}catch{return{notifications:!0,sound:!1,storyPush:!0,messagePreview:!0}}}function Ce(e){if(typeof e!=`object`||!e)return null;let{title:t,body:n,source:r,route:i,conversationId:a,agentId:o,icon:s}=e;return typeof t!=`string`||!t.trim()?null:{title:t.trim().slice(0,50),body:typeof n==`string`?n.trim().slice(0,120):``,source:typeof r==`string`&&r?r:`系统通知`,route:typeof i==`string`?i:void 0,conversationId:typeof a==`string`&&a?a:void 0,agentId:typeof o==`number`&&o>0?o:void 0,icon:typeof s==`string`&&s?s:void 0}}async function K(e){let t=Ce(e);if(!t)return{ok:!1,code:`error`,message:`消息格式不合法，缺少标题，已忽略`};let n=G();if(!n.notifications)return{ok:!1,code:`skipped`,message:`消息通知已关闭，可在「系统设置 → 通知」中开启`};if((t.route?.startsWith(`/scenes`)||t.source.includes(`剧情`)||t.source.includes(`角色`))&&!n.storyPush)return{ok:!1,code:`skipped`,message:`剧情更新推送已关闭`};l({type:W(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,...t.route?{route:t.route}:{},...t.agentId?{agent_id:t.agentId}:{},...t.conversationId?{conversation_uuid:t.conversationId}:{}}).catch(()=>{}),ee.getState().addNotification({type:W(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,route:t.route,conversationId:t.conversationId,agentId:t.agentId,icon:t.icon});let r={title:t.title,body:n.messagePreview?t.body:`你有一条新消息`,source:t.source,route:t.route,icon:t.icon,conversationId:t.conversationId,agentId:t.agentId,silent:!n.sound};if(window.notify)try{if(!await window.notify.isSupported())return q(r),{ok:!0,code:`fallback`,message:`当前系统不支持原生通知，已改用应用内弹窗`};let e=await window.notify.show(r);return e.ok?{ok:!0,stacked:e.stacked,message:e.stacked?`消息已合并为聚合通知`:`已展示系统通知`}:e.code===`unsupported`?(q(r),{ok:!0,code:`fallback`,message:`系统通知不可用，已改用应用内弹窗`}):(q(r),{ok:!1,code:`error`,message:e.message??`通知发送失败`})}catch(e){return q(r),{ok:!1,code:`error`,message:`通知发送失败：${e instanceof Error?e.message:String(e)}`}}return q(r),{ok:!0,code:`fallback`,message:`浏览器环境，已使用应用内弹窗`}}var we=new Set;function q(e){we.forEach(t=>t(e))}var Te=new Set([`send_proactive_message`,`create_client_skill`,`configure_agent_tts`]),Ee=[{type:`function`,function:{name:`configure_agent_tts`,description:`配置当前对话 Agent 自己的本机 TTS/歌声。配置只保存在当前客户端并按 Agent 隔离，不上传本地地址。仅在用户明确要求为当前 Agent 设置、切换或查看语音时使用。地址必须是用户电脑可访问的本机或局域网 HTTP(S) 服务；不要编造地址。`,parameters:{type:`object`,properties:{action:{type:`string`,enum:[`discover`,`status`,`configure`,`clear`],description:`discover 探测常见本机语音端口；status 查看当前配置；configure 保存当前 Agent 的覆盖；clear 删除当前 Agent 覆盖并恢复全局设置`},enabled:{type:`boolean`},auto_speak:{type:`boolean`},auto_sing:{type:`boolean`},voice_bubble:{type:`boolean`},speech:{type:`object`,description:`普通朗读配置`,properties:{endpoint:{type:`string`},protocol:{type:`string`,enum:[`openai`,`gpt-sovits`,`generic`]},voice:{type:`string`},model:{type:`string`},ref_audio_path:{type:`string`},prompt_text:{type:`string`},format:{type:`string`}}},singing:{type:`object`,description:`唱歌配置；普通 TTS 不要当作歌声服务`,properties:{endpoint:{type:`string`},protocol:{type:`string`,enum:[`openai`,`gpt-sovits`,`generic`]},voice:{type:`string`},model:{type:`string`},ref_audio_path:{type:`string`},prompt_text:{type:`string`},style:{type:`string`},format:{type:`string`}}}},required:[`action`]}}},{type:`function`,function:{name:`send_proactive_message`,description:`在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`要主动发送给用户的完整消息内容`}},required:[`content`]}}},{type:`function`,function:{name:`create_client_skill`,description:`创建并提交一个新的客户端 Skill。创建成功后会同时写入远端 Skill 库，并在客户端安装目录的 skill 文件夹保存 SKILL.md 和 skill.json 本地副本。仅在用户明确要求创建 Skill 时使用。`,parameters:{type:`object`,properties:{name:{type:`string`,description:`Skill 名称，需要唯一`},description:{type:`string`,description:`Skill 的简要说明`},body:{type:`string`,description:`完整的 Skill 指令、触发条件和执行步骤`},category:{type:`string`,description:`Skill 分类，例如 工具、写作、开发`},version:{type:`string`,description:`版本号，默认 1.0.0`},tags:{type:`array`,items:{type:`string`},description:`触发词或标签`}},required:[`name`,`description`,`body`]}}}];function J(e,t){if(!t||typeof t!=`object`)return e;let n=t,r=[`openai`,`gpt-sovits`,`generic`].includes(String(n.protocol??``))?String(n.protocol):e.protocol,i=(e,t)=>n[e]===void 0?t:String(n[e]).trim();return{endpoint:i(`endpoint`,e.endpoint),protocol:r,voice:i(`voice`,e.voice),model:i(`model`,e.model),refAudioPath:i(`ref_audio_path`,e.refAudioPath),promptText:i(`prompt_text`,e.promptText),style:i(`style`,e.style),format:i(`format`,e.format)||`wav`}}function Y(e){return{enabled:e.enabled,auto_speak:e.autoSpeak,auto_sing:e.autoSing,voice_bubble:e.voiceBubble,speech:e.speech,singing:e.singing}}function X(e){if(!e.trim())return;let t;try{t=new URL(e)}catch{throw Error(`TTS 地址格式不正确`)}if(![`http:`,`https:`].includes(t.protocol))throw Error(`TTS 地址只支持 http 或 https`);let n=t.hostname.toLowerCase().replace(/^\[|\]$/g,``),r=/^172\.(\d{1,2})\./.exec(n);if(!(n===`localhost`||n===`0.0.0.0`||n===`::1`||n.endsWith(`.local`)||/^127\./.test(n)||/^10\./.test(n)||/^192\.168\./.test(n)||r&&Number(r[1])>=16&&Number(r[1])<=31))throw Error(`TTS 地址必须是本机或局域网地址`)}function De(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function Z(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function Oe(e,o){let s=De(e.arguments);if(e.name===`send_proactive_message`){let t=String(s.content??``).trim();if(!t)return Z(e,{ok:!1,error:`主动消息不能为空`});if(!o?.conversationId)return Z(e,{ok:!1,error:`缺少当前对话，无法主动发送`});let n=await d(o.conversationId,t);if(n.status!==200)return Z(e,{ok:!1,error:n.info||`主动消息发送失败`});if(typeof window<`u`){window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:n.data.message_id,content:n.data.content,conversationUuid:o.conversationId,triggerType:`client`}}));let e=window.__activeConversationUuid;typeof document<`u`&&document.hasFocus()&&e===o.conversationId||K({title:`AI 主动消息`,body:t.slice(0,80),source:`主动对话`,route:`/dialogue`,conversationId:o.conversationId})}return Z(e,{ok:!0,...n.data})}if(e.name===`create_client_skill`){let n=String(s.name??``).trim(),r=String(s.description??``).trim(),i=String(s.body??``).trim();if(!n||!i)return Z(e,{ok:!1,error:`创建 Skill 至少需要 name 和 body`});let a=await t({name:n,description:r,body:i,category:String(s.category??`skill`).trim()||`skill`,version:String(s.version??`1.0.0`).trim()||`1.0.0`,tags:Array.isArray(s.tags)?s.tags.map(e=>String(e).trim()).filter(Boolean):[]});return a.status===200?Z(e,{ok:!0,skill_id:a.data.skill_id,local_path:a.data.local_path,local_save_error:a.data.local_save_error}):Z(e,{ok:!1,error:a.info||`Skill 创建失败`})}if(e.name===`configure_agent_tts`){if(!o?.agentId||o.agentId<=0)return Z(e,{ok:!1,error:`缺少当前 Agent，无法保存独立语音配置`});let t=String(s.action??`status`);if(t===`discover`){if(!window.localVoiceTools)return Z(e,{ok:!1,error:`本地语音发现仅在桌面客户端可用`});let t=await window.localVoiceTools.discover();return Z(e,t.ok?{ok:!0,services:t.data.services,note:t.data.services.length>0?`请根据协议选择服务，再调用 configure 保存到当前 Agent。`:`未发现常见端口；请让用户提供实际本地服务地址，不要猜端口。`}:t)}if(t===`clear`)return r(o.agentId),Z(e,{ok:!0,cleared:!0,config:Y(a(o.agentId))});if(t===`configure`){let t=a(o.agentId),r={enabled:typeof s.enabled==`boolean`?s.enabled:t.enabled,autoSpeak:typeof s.auto_speak==`boolean`?s.auto_speak:t.autoSpeak,autoSing:typeof s.auto_sing==`boolean`?s.auto_sing:t.autoSing,voiceBubble:typeof s.voice_bubble==`boolean`?s.voice_bubble:t.voiceBubble,speech:J(t.speech,s.speech),singing:J(t.singing,s.singing)};try{X(r.speech.endpoint),X(r.singing.endpoint),n(o.agentId,r)}catch(t){return Z(e,{ok:!1,error:t instanceof Error?t.message:String(t)})}return Z(e,{ok:!0,saved:!0,agent_id:o.agentId,config:Y(r)})}return Z(e,{ok:!0,agent_id:o.agentId,inherited_from_global:!i().agentProfiles[String(o.agentId)],config:Y(a(o.agentId))})}return Z(e,{ok:!1,error:`未知客户端操作：${e.name}`})}function ke(){return Ee}var Ae=new Set([`web_search`,`web_fetch`]),je=new Set([`terminal_exec`]);function Q(){let e=typeof window<`u`&&!!window.webTools,t=typeof window<`u`&&!!window.desktopTools,n=typeof window<`u`&&!!window.terminalTools;return e||t||n||F()}function $(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Me(e){let t;try{let n=window.webTools;t=n?await n.tool(e.name,$(e.arguments)):{ok:!1,error:`联网工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function Ne(e,t){let n=t?.supportsInteraction===!0;return s.has(e.name)?c(e,{...t,supportsInteraction:n}):await o(e,{...t,supportsInteraction:n})||(N.has(e.name)?ge(e):Te.has(e.name)?Oe(e,t):je.has(e.name)?xe(e):Ae.has(e.name)?Me(e):re(e))}function Pe(e,t){let n=$(t);switch(e){case`open_webpage`:case`browser_search`:case`browser_snapshot`:case`browser_read`:case`browser_click`:case`browser_type`:case`browser_eval`:case`browser_back`:case`browser_forward`:case`browser_reload`:return _e(e,t);case`web_search`:return`联网搜索：`+String(n.query??``);case`web_fetch`:return`阅读网页：`+String(n.url??``);case`desktop_write_file`:return`写入文件：`+String(n.path??``);case`desktop_read_file`:return`读取文件：`+String(n.path??``);case`terminal_exec`:return`执行命令：`+String(n.command??``);case`send_proactive_message`:return`主动发送消息：`+String(n.content??``).slice(0,80);case`create_client_skill`:return`创建 Skill：`+String(n.name??``);case`configure_agent_tts`:return n.action===`clear`?`恢复 Agent 默认语音`:n.action===`status`?`查看 Agent 语音配置`:`配置 Agent 语音`;case`desktop_list_dir`:return`查看目录：`+String(n.path??`桌面目录`);case`desktop_parse_document`:return`解析文件：`+String(n.path??``);case`desktop_now_playing`:return`查看当前播放媒体`;case`desktop_list_roots`:return`查看可用磁盘`;case`desktop_system_info`:return`读取系统信息`;case`ask_user_choice`:return`等待选择：`+String(n.title??n.question??``);case`request_user_approval`:return`等待确认：`+String(n.title??``);default:return e}}export{u as _,G as a,M as c,B as d,I as f,te as g,g as h,ke as i,F as l,x as m,Ne as n,K as o,b as p,Q as r,ye as s,Pe as t,R as u};