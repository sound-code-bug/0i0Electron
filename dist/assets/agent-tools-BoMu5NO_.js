import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{t}from"./react-DlmbjZJV.js";import{i as n}from"./request-8bQ0D3kh.js";import{n as r}from"./client-characters-BHHMi7HN.js";import{a as i,n as a,o}from"./interaction-tools-CeMSMega.js";import{n as s,r as c}from"./notificationStore-DhQAN4JS.js";function l(e){return n(`/client/proactive/ack-batch`,{conversation_id:e},{skipErrorToast:!0})}function u(e,t){return n(`/client/proactive/send`,{conversation_id:e,content:t})}var d=e(t(),1),f={status:`idle`},p=null,m=null,h=null,g=null,_=new Set;function v(e){f=e,_.forEach(e=>e())}function ee(e){return _.add(e),()=>_.delete(e)}function y(){return f}function te(){return p}function b(){return(0,d.useSyncExternalStore)(ee,y,y)}function x(){p?.getTracks().forEach(e=>e.stop()),p=null,m&&(m.pause(),m.srcObject=null),m=null,g=null}async function S(e){e.readyState>=2&&e.videoWidth>0||await new Promise((t,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);e.onloadeddata=()=>{window.clearTimeout(r),t()},e.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}})}async function ne(){if(f.status!==`active`)return h||(h=(async()=>{v({status:`starting`});try{if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);p=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:960},height:{ideal:540}}}),m=document.createElement(`video`),m.muted=!0,m.playsInline=!0,m.srcObject=p,await S(m),await m.play(),p.getVideoTracks()[0]?.addEventListener(`ended`,()=>C(),{once:!0}),v({status:`active`})}catch(e){throw x(),v({status:`error`,error:e instanceof Error?e.message:`摄像头开启失败`}),e}finally{h=null}})(),h)}function C(){x(),v({status:`idle`})}function re(e,t,n){let r=document.createElement(`canvas`);r.width=32,r.height=18;let i=r.getContext(`2d`);if(!i)return[];i.drawImage(e.canvas,0,0,t,n,0,0,32,18);let a=i.getImageData(0,0,32,18).data,o=[];for(let e=0;e<a.length;e+=4)o.push((a[e]*.299+a[e+1]*.587+a[e+2]*.114)/255);return o}async function w(e){if(f.status!==`active`||!m)return null;await S(m);let t=m.videoWidth||960,n=m.videoHeight||540,r=Math.min(640,t),i=Math.max(1,Math.round(n/t*r)),a=document.createElement(`canvas`);a.width=r,a.height=i;let o=a.getContext(`2d`,{willReadFrequently:!0});if(!o)throw Error(`无法创建摄像头画布`);o.drawImage(m,0,0,r,i);let s=re(o,r,i),c=e?.changeThreshold??.075,l=!g||e?.force===!0||s.reduce((e,t,n)=>e+Math.abs(t-(g?.[n]??t)),0)/Math.max(1,s.length)>=c,u=Date.now();return l&&(g=s,v({status:`active`,lastFrameAt:u,lastChangedAt:u})),{imageDataUrl:a.toDataURL(`image/jpeg`,.78),width:r,height:i,changed:l}}var ie=[{type:`function`,function:{name:`desktop_list_roots`,description:`列出本机可用的盘符，并返回 C 盘允许访问的用户目录。C 盘只开放当前用户的桌面、图片、文档、下载、视频和音乐；D 盘及其他本地盘可用。用户没有给出具体路径、需要先确认数据位置时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_system_info`,description:`读取本机基础系统信息：操作系统、版本、架构、CPU 型号、内存和运行时长。不会读取 C 盘文件。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_now_playing`,description:`读取本机当前正在播放的媒体信息。用户询问正在听什么、看什么或播放状态时使用。`,parameters:{type:`object`,properties:{},required:[]}}},{type:`function`,function:{name:`desktop_write_file`,description:`在用户电脑上写入或新建一个文本文件（可覆盖），仅用于用户明确要求保存/生成文件（HTML 页面、文档、md、txt 等）。不要用本工具创建临时脚本或代码文件来执行——运行代码请用 terminal_exec 内联（python -c "代码" / node -e "代码"）。支持绝对路径（如 H:\\项目\\file.txt）和相对路径（相对桌面目录）。content 必须传完整、合法、可直接打开的文件内容；生成 HTML 时必须包含 <!DOCTYPE html>、<html lang="zh-CN">、<head><meta charset="UTF-8"></head>、<body>，所有标签成对闭合、属性冒号齐全（如 <h1 style="color: red;">标题</h1>），不要遗漏尖括号 < >。path 带扩展名，例如 index.html 或 note.md；若传成目录名或留空会自动生成文件名。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径（带扩展名）。可以是桌面、图片、文档、下载、视频、音乐，或其他非 C 盘路径；禁止 Windows、Program Files、AppData、ProgramData 等系统目录。相对路径以桌面为基准。`},content:{type:`string`,description:`文件完整内容，原样写入`}},required:[`path`,`content`]}}},{type:`function`,function:{name:`desktop_read_file`,description:`读取用户电脑上某个文本文件的内容。支持绝对路径和相对路径（相对桌面）。用户询问某个文件内容、需要基于文件回答时使用。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`文件路径。可以读取桌面、图片、文档、下载、视频、音乐，或其他非 C 盘文件；系统目录永久禁止。相对路径以桌面为基准。`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_parse_document`,description:`解析用户本地的 CSV、JSON、Markdown 或文本文件。用户明确给出文件路径、拖入文件后要求总结/提问/整理内容时使用。可以访问桌面、图片、文档、下载、视频、音乐和其他非 C 盘目录；系统目录永久禁止。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`可访问文件路径，例如 C:\\Users\\用户名\\Documents\\报告.md 或 H:\\资料\\报告.md`}},required:[`path`]}}},{type:`function`,function:{name:`desktop_list_dir`,description:`列出用户电脑上允许目录中的文件与子目录。C 盘只允许桌面、图片、文档、下载、视频和音乐；系统目录永久禁止。`,parameters:{type:`object`,properties:{path:{type:`string`,description:`目录路径，例如 C:\\Users\\用户名\\Desktop、C:\\Users\\用户名\\Pictures 或 H:\\AI剧情对话；留空表示桌面`}},required:[]}}}];function ae(){return typeof window>`u`||!window.desktopTools?[]:ie}function oe(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function se(e){let t;try{let n=window.desktopTools;t=n?await n.tool(e.name,oe(e.arguments)):{ok:!1,error:`桌面工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var T={controller:`idle`,busy:!1,generation:0,label:`浏览器待命`,updatedAt:Date.now()},ce=new Set;function E(e){T={...T,...e,updatedAt:Date.now()};for(let e of ce)e()}function le(){return{code:`BROWSER_USER_CONTROL`,message:`浏览器控制权正在切换，请稍后重试。`}}function ue(e=`浏览器已关闭`){return E({controller:`idle`,busy:!1,generation:T.generation+1,label:e}),T}function D(e){if(T.controller===`user`)return{ok:!1,error:le()};if(T.busy)return{ok:!1,error:{code:`BROWSER_AGENT_BUSY`,message:`浏览器正在执行上一步操作，请等待完成后再试。`}};T.controller!==`agent`&&(T={...T,controller:`agent`,generation:T.generation+1});let t=T.generation;return E({busy:!0,label:e}),{ok:!0,generation:t}}function O(e){return T.controller===`agent`&&T.generation===e}function k(e,t=`等待下一步指令`){O(e)&&E({busy:!1,label:t})}var de=`(() => {\r
  const GLOBAL_KEY = "__AGENT_VISIBLE_CURSOR__";\r
  if (window[GLOBAL_KEY]?.root?.isConnected) return;\r
\r
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));\r
  const finite = (value, fallback) =>\r
    Number.isFinite(value) ? value : fallback;\r
\r
  const host = document.createElement("div");\r
  host.setAttribute("data-agent-visible-cursor", "");\r
  host.setAttribute("aria-hidden", "true");\r
  host.style.cssText = [\r
    "all: initial",\r
    "position: fixed",\r
    "inset: 0",\r
    "z-index: 2147483647",\r
    "pointer-events: none",\r
    "contain: strict",\r
    "display: block",\r
  ].join(";");\r
\r
  const shadow = host.attachShadow({ mode: "open" });\r
  shadow.innerHTML = \`\r
    <style>\r
      :host {\r
        all: initial;\r
      }\r
\r
      .stage {\r
        position: fixed;\r
        inset: 0;\r
        overflow: hidden;\r
        pointer-events: none;\r
      }\r
\r
      .cursor {\r
        position: absolute;\r
        left: 0;\r
        top: 0;\r
        width: 28px;\r
        height: 32px;\r
        transform: translate3d(-100px, -100px, 0);\r
        transform-origin: 4px 2px;\r
        will-change: transform;\r
        opacity: 0.9;\r
        transition: opacity 140ms ease, filter 140ms ease, scale 140ms ease;\r
        filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.32));\r
      }\r
\r
      .cursor[data-state="active"],\r
      .cursor[data-state="typing"] {\r
        opacity: 1;\r
      }\r
\r
      .cursor[data-state="click"] {\r
        opacity: 1;\r
        scale: 0.88;\r
      }\r
\r
      .cursor[data-state="error"] {\r
        opacity: 1;\r
        filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.75));\r
      }\r
\r
      .pointer {\r
        position: absolute;\r
        inset: 0;\r
        display: block;\r
      }\r
\r
      .halo {\r
        position: absolute;\r
        width: 11px;\r
        height: 11px;\r
        left: 15px;\r
        top: 18px;\r
        border: 2px solid rgba(255, 255, 255, 0.94);\r
        border-radius: 999px;\r
        background: #2563eb;\r
        box-shadow:\r
          0 0 0 2px rgba(37, 99, 235, 0.28),\r
          0 2px 8px rgba(0, 0, 0, 0.28);\r
        opacity: 0.78;\r
        transition: opacity 140ms ease, background 140ms ease, scale 140ms ease;\r
      }\r
\r
      .cursor[data-state="active"] .halo,\r
      .cursor[data-state="typing"] .halo,\r
      .cursor[data-state="click"] .halo {\r
        opacity: 1;\r
      }\r
\r
      .cursor[data-state="click"] .halo {\r
        scale: 1.15;\r
      }\r
\r
      .cursor[data-state="error"] .halo {\r
        background: #ef4444;\r
        box-shadow:\r
          0 0 0 2px rgba(239, 68, 68, 0.28),\r
          0 2px 8px rgba(0, 0, 0, 0.28);\r
      }\r
\r
      .ring {\r
        position: absolute;\r
        border: 2px solid #2563eb;\r
        border-radius: 8px;\r
        background: rgba(37, 99, 235, 0.08);\r
        box-shadow:\r
          0 0 0 1px rgba(255, 255, 255, 0.72) inset,\r
          0 0 0 4px rgba(37, 99, 235, 0.13);\r
        opacity: 0;\r
        transform: scale(0.98);\r
        transition: opacity 110ms ease, transform 110ms ease;\r
        will-change: left, top, width, height, opacity;\r
      }\r
\r
      .ring[data-visible="true"] {\r
        opacity: 1;\r
        transform: scale(1);\r
      }\r
\r
      .pulse {\r
        position: absolute;\r
        width: 24px;\r
        height: 24px;\r
        left: 9px;\r
        top: 13px;\r
        border: 2px solid #60a5fa;\r
        border-radius: 999px;\r
        opacity: 0;\r
        transform: translate(-50%, -50%) scale(0.35);\r
      }\r
\r
      .pulse[data-on="true"] {\r
        animation: agent-cursor-pulse 360ms ease-out;\r
      }\r
\r
      @keyframes agent-cursor-pulse {\r
        0% {\r
          opacity: 0.95;\r
          transform: translate(-50%, -50%) scale(0.4);\r
        }\r
        100% {\r
          opacity: 0;\r
          transform: translate(-50%, -50%) scale(2.35);\r
        }\r
      }\r
\r
      @media (prefers-reduced-motion: reduce) {\r
        .cursor,\r
        .halo,\r
        .ring {\r
          transition-duration: 1ms !important;\r
        }\r
      }\r
    </style>\r
    <div class="stage" part="stage">\r
      <div class="ring" data-visible="false"></div>\r
      <div class="cursor" data-state="idle">\r
        <svg class="pointer" viewBox="0 0 28 32" aria-hidden="true">\r
          <path\r
            d="M5 3.4 23.1 19.7l-8.7.8-4.2 8.1L5 3.4Z"\r
            fill="#111827"\r
            stroke="#fff"\r
            stroke-width="2.4"\r
            stroke-linejoin="round"\r
          />\r
        </svg>\r
        <span class="halo"></span>\r
        <span class="pulse"></span>\r
      </div>\r
    </div>\r
  \`;\r
\r
  const cursor = shadow.querySelector(".cursor");\r
  const ring = shadow.querySelector(".ring");\r
  const pulse = shadow.querySelector(".pulse");\r
\r
  document.documentElement.appendChild(host);\r
\r
  let x = Math.max(64, innerWidth - 96);\r
  let y = 84;\r
  let stateName = "idle";\r
  let animation = null;\r
  let resolveAnimation = null;\r
  let destroyed = false;\r
  let actionGeneration = 0;\r
\r
  const paint = () => {\r
    cursor.style.transform = \`translate3d(\${x}px, \${y}px, 0)\`;\r
  };\r
\r
  const finishAnimation = (cancelled) => {\r
    if (!resolveAnimation) return;\r
    const resolve = resolveAnimation;\r
    resolveAnimation = null;\r
    resolve({ ok: !cancelled, cancelled: Boolean(cancelled), x, y });\r
  };\r
\r
  const normalizePoints = (points) => {\r
    if (!Array.isArray(points) || points.length === 0) {\r
      return [{ x, y }];\r
    }\r
\r
    const normalized = points\r
      .map((point) => ({\r
        x: clamp(finite(Number(point?.x), x), 0, innerWidth),\r
        y: clamp(finite(Number(point?.y), y), 0, innerHeight),\r
      }))\r
      .filter(\r
        (point, index, list) =>\r
          index === 0 ||\r
          point.x !== list[index - 1].x ||\r
          point.y !== list[index - 1].y,\r
      );\r
\r
    if (normalized[0].x !== x || normalized[0].y !== y) {\r
      normalized.unshift({ x, y });\r
    }\r
    return normalized;\r
  };\r
\r
  const pathDistance = (points) => {\r
    let distance = 0;\r
    for (let index = 1; index < points.length; index += 1) {\r
      distance += Math.hypot(\r
        points[index].x - points[index - 1].x,\r
        points[index].y - points[index - 1].y,\r
      );\r
    }\r
    return distance;\r
  };\r
\r
  const movePath = (points, options = {}) => {\r
    if (destroyed || !host.isConnected) {\r
      return Promise.resolve({ ok: false, cancelled: true, x, y });\r
    }\r
\r
    const route = normalizePoints(points);\r
    const distance = pathDistance(route);\r
    if (distance < 0.5) {\r
      x = route[route.length - 1].x;\r
      y = route[route.length - 1].y;\r
      paint();\r
      return Promise.resolve({ ok: true, cancelled: false, x, y });\r
    }\r
\r
    if (animation) {\r
      const previous = animation;\r
      animation = null;\r
      previous.onfinish = null;\r
      previous.oncancel = null;\r
      previous.cancel();\r
      finishAnimation(true);\r
    }\r
\r
    const pixelsPerSecond = clamp(\r
      finite(Number(options.pixelsPerSecond), 2600),\r
      900,\r
      3600,\r
    );\r
    const minDuration = clamp(\r
      finite(Number(options.minDuration), 90),\r
      60,\r
      180,\r
    );\r
    const maxDuration = clamp(\r
      finite(Number(options.maxDuration), 260),\r
      minDuration,\r
      360,\r
    );\r
    const duration = clamp(\r
      (distance / pixelsPerSecond) * 1000,\r
      minDuration,\r
      maxDuration,\r
    );\r
    const easing =\r
      typeof options.easing === "string"\r
        ? options.easing\r
        : "cubic-bezier(0.22, 0.78, 0.22, 1)";\r
\r
    const generation = ++actionGeneration;\r
    const keyframes = route.map((point, index) => ({\r
      transform: \`translate3d(\${point.x}px, \${point.y}px, 0)\`,\r
      offset: route.length === 1 ? 1 : index / (route.length - 1),\r
    }));\r
    const finalPoint = route[route.length - 1];\r
\r
    if (typeof cursor.animate === "function") {\r
      return new Promise((resolve) => {\r
        resolveAnimation = resolve;\r
        animation = cursor.animate(keyframes, {\r
          duration,\r
          easing,\r
          fill: "forwards",\r
        });\r
        animation.onfinish = () => {\r
          animation = null;\r
          x = finalPoint.x;\r
          y = finalPoint.y;\r
          paint();\r
          finishAnimation(false);\r
        };\r
        animation.oncancel = () => {\r
          const cancelled = generation !== actionGeneration;\r
          animation = null;\r
          if (cancelled) finishAnimation(true);\r
        };\r
      });\r
    }\r
\r
    return new Promise((resolve) => {\r
      resolveAnimation = resolve;\r
      const startX = x;\r
      const startY = y;\r
      const startedAt = performance.now();\r
\r
      const tick = (now) => {\r
        if (generation !== actionGeneration || destroyed) {\r
          finishAnimation(true);\r
          return;\r
        }\r
\r
        const progress = clamp((now - startedAt) / duration, 0, 1);\r
        const eased = 1 - Math.pow(1 - progress, 3);\r
        x = startX + (finalPoint.x - startX) * eased;\r
        y = startY + (finalPoint.y - startY) * eased;\r
        paint();\r
\r
        if (progress < 1) {\r
          animation = requestAnimationFrame(tick);\r
          return;\r
        }\r
\r
        animation = null;\r
        x = finalPoint.x;\r
        y = finalPoint.y;\r
        paint();\r
        finishAnimation(false);\r
      };\r
\r
      animation = requestAnimationFrame(tick);\r
    });\r
  };\r
\r
  const setState = (nextState) => {\r
    const allowed = new Set(["idle", "active", "click", "typing", "error"]);\r
    stateName = allowed.has(nextState) ? nextState : "idle";\r
    cursor.setAttribute("data-state", stateName);\r
  };\r
\r
  const pulseOnce = () => {\r
    pulse.removeAttribute("data-on");\r
    void pulse.offsetWidth;\r
    pulse.setAttribute("data-on", "true");\r
    window.setTimeout(() => pulse.removeAttribute("data-on"), 320);\r
  };\r
\r
  const showTarget = (rect) => {\r
    if (!rect) return;\r
    const pad = 5;\r
    ring.style.left = \`\${clamp(rect.left - pad, 0, innerWidth)}px\`;\r
    ring.style.top = \`\${clamp(rect.top - pad, 0, innerHeight)}px\`;\r
    ring.style.width = \`\${Math.max(0, rect.width + pad * 2)}px\`;\r
    ring.style.height = \`\${Math.max(0, rect.height + pad * 2)}px\`;\r
    ring.setAttribute("data-visible", "true");\r
  };\r
\r
  const hideTarget = () => {\r
    ring.setAttribute("data-visible", "false");\r
  };\r
\r
  const cancel = () => {\r
    actionGeneration += 1;\r
    if (animation) {\r
      const previous = animation;\r
      animation = null;\r
      previous.onfinish = null;\r
      previous.oncancel = null;\r
      previous.cancel();\r
    }\r
    finishAnimation(true);\r
    hideTarget();\r
    setState("idle");\r
    paint();\r
  };\r
\r
  const handleViewportChange = () => {\r
    x = clamp(x, 0, innerWidth);\r
    y = clamp(y, 0, innerHeight);\r
    paint();\r
  };\r
\r
  const seedPosition = (point) => {\r
    x = clamp(finite(Number(point?.x), x), 0, innerWidth);\r
    y = clamp(finite(Number(point?.y), y), 0, innerHeight);\r
    paint();\r
    return { x, y };\r
  };\r
\r
  const destroy = () => {\r
    destroyed = true;\r
    cancel();\r
    window.removeEventListener("resize", handleViewportChange);\r
    window.removeEventListener("visualviewport", handleViewportChange);\r
    host.remove();\r
    if (window[GLOBAL_KEY] === api) delete window[GLOBAL_KEY];\r
  };\r
\r
  const ensure = () => {\r
    if (destroyed) return false;\r
    if (!host.isConnected) document.documentElement.appendChild(host);\r
    paint();\r
    return true;\r
  };\r
\r
  window.addEventListener("resize", handleViewportChange, { passive: true });\r
  window.addEventListener("visualviewport", handleViewportChange, {\r
    passive: true,\r
  });\r
\r
  const api = {\r
    root: host,\r
    ensure,\r
    seedPosition,\r
    get visible() {\r
      return host.isConnected;\r
    },\r
    get state() {\r
      return stateName;\r
    },\r
    get position() {\r
      return { x, y };\r
    },\r
    moveTo(point, options = {}) {\r
      return movePath(point ? [point] : [], options);\r
    },\r
    movePath,\r
    setState,\r
    pulse: pulseOnce,\r
    showTarget,\r
    hideTarget,\r
    cancel,\r
    destroy,\r
  };\r
\r
  window[GLOBAL_KEY] = api;\r
  paint();\r
})();\r
`,fe=`(() => {
  const cursor = window.__AGENT_VISIBLE_CURSOR__
  if (!cursor) return JSON.stringify({ ok: true, data: { cancelled: false } })
  cursor.cancel()
  return JSON.stringify({ ok: true, data: { cancelled: true, position: cursor.position } })
})()`,A=`JSON.stringify({
  ok: false,
  error: 'Browser cursor runtime is not installed. Open or reload the page first.'
})`;function j(){return String.raw`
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
  `}function pe(e,t){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${A}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${j()}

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
})()`}function me(e,t,n=!1){return`(async () => {
  const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const el = ${e}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }

    const cursor = window.__AGENT_VISIBLE_CURSOR__
    if (!cursor) return ${A}
    cursor.ensure()
    cursor.setState('active')

    try {
      ${j()}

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
})()`}var M=`a[href],button,input,textarea,select,[role="button"],[tabindex],[contenteditable]`,he=6e3,N=64,P=120,F=160;function I(){return`(() => {
  const seen = new Set()
  const items = []
  const nodes = Array.from(document.querySelectorAll('${M}'))
  for (let i = 0; i < nodes.length; i += 1) {
    if (items.length >= ${P}) break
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
      .toString().replace(/\\s+/g, ' ').trim().slice(0, ${N})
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
      info.href = href.slice(0, ${F})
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
})()`}function L(e){return e.selector?`document.querySelector(${JSON.stringify(e.selector)})`:e.text?`Array.from(document.querySelectorAll('${M}')).find((el) => {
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
    })`:`Array.from(document.querySelectorAll('${M}'))[${typeof e.index==`number`?e.index:0}]`}function R(e){return pe(L(e),N)}function ge(e,t,n=!1){return me(L(e),t,n)}function _e(){return`(() => {
  const body = document.body
  const text = body ? body.innerText.replace(/\\s+/g, ' ').trim() : ''
  const meta = document.querySelector('meta[name="description"]')
  const description = meta && meta.content ? meta.content : ''
  return JSON.stringify({
    ok: true,
    data: { url: location.href, title: document.title, description, text: text.slice(0, ${he}) },
  })
})()`}function ve(e){return`(() => {
  try {
    const __r = eval(${JSON.stringify(e)})
    return JSON.stringify({ ok: true, data: __r === undefined ? null : __r })
  } catch (e) {
    return JSON.stringify({ ok: false, error: String((e && e.message) || e) })
  }
})()`}function z(e){return`(() => { ${e===`back`?`history.back()`:e===`forward`?`history.forward()`:`location.reload()`}; return JSON.stringify({ ok: true, data: { action: '${e}' } }) })()`}var B=[{type:`function`,function:{name:`open_webpage`,description:`在侧边栏浏览器中打开一个明确的网页地址或本地文件（所有浏览器操作的前置步骤）。当用户指定具体站点或平台并要求在站内寻找内容时，必须先用本工具打开对应站点首页，再调用 browser_snapshot、browser_type、browser_click、browser_read 完成站内搜索，禁止把站内任务降级为 browser_search。用户给出明确 URL 或本地文件路径时也使用本工具。参数 url 支持 http://、https:// 和本机文件路径；打开后可用 browser_snapshot → browser_click/browser_type → browser_read 等工具链操作页面。必须实际调用工具，不能只用文字声称已打开。`,parameters:{type:`object`,properties:{url:{type:`string`,description:`网页地址（http/https），或本机文件路径（C:\\...\\index.html，自动转 file://）`}},required:[`url`]}}},{type:`function`,function:{name:`browser_search`,description:`打开搜索结果页。只要问题涉及最新信息、实时数据、新闻、价格、政策、产品文档、教程、事实核验，或你无法确定且可以通过外部资料查证，即使用户没有明确说“搜索”，也应主动调用本工具。用户没有指定站点时执行全网搜索；用户指定小红书、知乎、百度、哔哩哔哩等具体站点时，必须把站点地址或域名传入 site_url 执行站内搜索，不要调用 open_webpage 后再手工点搜索框。执行后必须继续用 browser_snapshot / browser_read 阅读真实结果，再基于结果回答；不能只回复搜索结果或编造网页内容。`,parameters:{type:`object`,properties:{query:{type:`string`,description:`要搜索的关键词，例如“AI 短剧 教程”`},site_url:{type:`string`,description:`站内搜索时必填：目标站点地址或域名，例如 https://www.xiaohongshu.com、知乎。全网搜索时留空。`}},required:[`query`]}}},{type:`function`,function:{name:`browser_snapshot`,description:`获取当前浏览器页面的可交互元素快照（按钮/链接/输入框等，含 index 索引）。必须先调用 open_webpage 打开页面后才能使用。执行 browser_click / browser_type 前必须先调用本工具获取元素索引。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_read`,description:`读取当前浏览器页面的内容：标题、URL、meta 描述与正文文本（截断）。用于了解页面里有什么，例如搜索结果、文章内容、表单字段。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_click`,description:`点击页面中的元素。优先用 text 按按钮/链接文字定位；也可用 index（来自刚刚的 browser_snapshot）或 selector。页面重绘后 index 可能失效，此时不要继续使用旧 index，应重新 browser_snapshot 或改用 text。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器，例如 "#search-btn" 或 ".nav a"`},text:{type:`string`,description:`按钮或链接上的可见文字，例如“搜索”“评论”“发布”`}},required:[]}}},{type:`function`,function:{name:`browser_type`,description:`在输入框、文本域或 contenteditable 编辑框中输入文本（兼容 React/Vue 受控组件）。index 来自刚刚的 browser_snapshot，也可用 selector。搜索框输入完成后应传 submit=true 直接回车提交，避免页面重绘导致 index 失效。内容输入完成后必须重新 browser_snapshot 再继续操作。`,parameters:{type:`object`,properties:{index:{type:`number`,description:`browser_snapshot 返回的元素索引`},selector:{type:`string`,description:`CSS 选择器（与 index 二选一，优先 index）`},text:{type:`string`,description:`要输入的文本内容`},submit:{type:`boolean`,description:`输入后按下 Enter。搜索框、站内检索等需要直接提交时设为 true；评论发布应优先点击发布按钮。`}},required:[`text`]}}},{type:`function`,function:{name:`browser_eval`,description:`在已打开的页面中执行 JavaScript 表达式并返回结果。必须先调用 open_webpage 打开页面后才能使用。用于读取 DOM 状态（如 document.querySelector(".price")?.textContent）或执行高级操作。`,parameters:{type:`object`,properties:{script:{type:`string`,description:`JavaScript 表达式，例如 document.title`}},required:[`script`]}}},{type:`function`,function:{name:`browser_back`,description:`浏览器后退一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_forward`,description:`浏览器前进一页。`,parameters:{type:`object`}}},{type:`function`,function:{name:`browser_reload`,description:`刷新当前页面。`,parameters:{type:`object`}}}],ye=new Set(B.map(e=>e.function.name)),V=null;function H(){return V!==null||typeof window<`u`&&!!window.browserView}function be(e){V=e}var xe=/(打开|进入|访问|浏览|看看|搜|查|找).{0,12}(网页|网站|网址|页面|浏览器|侧边栏|小红书|百度|谷歌|bing|淘宝|京东|教程|资料|攻略|新闻|视频)|(网页|网站|网址|浏览器|侧边栏|小红书|百度|谷歌).{0,8}(打开|进入|访问|搜|查|找|看看)|(搜|查|找).{0,12}(一下|一个|一下儿)?.{0,12}(教程|资料|攻略|新闻|网页|网站|内容)|https?:\/\/|\.(com|cn|net|org)\b/i;function Se(e){return e?xe.test(e):!1}function U(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}function W(e){let t=(e||``).trim();t=t.replace(/^`+|`+$/g,``).trim();let n=t.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);return n&&(t=n[1].trim()),(t.startsWith(`"`)&&t.endsWith(`"`)||t.startsWith(`'`)&&t.endsWith(`'`)||t.startsWith(`“`)&&t.endsWith(`”`)||t.startsWith(`‘`)&&t.endsWith(`’`))&&(t=t.slice(1,-1).trim()),t=t.replace(/[，。！？；;、]+$/g,``).trim(),t?/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(t)?/^file:\/\/(?!\/)/i.test(t)?t.replace(/^file:\/\//i,`file:///`):t:/^[a-zA-Z]:[\\/]/.test(t)?`file:///`+t.replace(/\\/g,`/`):`http://${t}`:``}function G(e){return{ok:!1,error:{code:e.code,message:e.message}}}function K(){return G({code:`BROWSER_CONTROL_LOST`,message:`浏览器控制权已变更，本次操作已取消。`})}async function q(e,t,n){let r=V;if(!r)return{ok:!1,error:`侧边栏浏览器尚未就绪`};let i=D(e);if(!i.ok)return G(i.error);try{let e=await r.evalJs(t,n);if(!O(i.generation))return K();if(typeof e==`string`)try{return JSON.parse(e)}catch{return e}return e}catch(e){return{ok:!1,error:{code:`BROWSER_EXEC_FAILED`,message:e instanceof Error?e.message:String(e)}}}finally{k(i.generation)}}function Ce(e){return`https://www.bing.com/search?q=${encodeURIComponent(e)}`}var we={小红书:`https://www.xiaohongshu.com`,知乎:`https://www.zhihu.com`,百度:`https://www.baidu.com`,哔哩哔哩:`https://www.bilibili.com`,B站:`https://www.bilibili.com`};function Te(e){let t=e.trim();return t?W(we[t]||t):``}function Ee(e,t){let n;try{n=new URL(e)}catch{return``}let r=n.hostname.toLowerCase().replace(/^www\./,``),i=encodeURIComponent(t);return r===`xiaohongshu.com`||r.endsWith(`.xiaohongshu.com`)?`https://www.xiaohongshu.com/search_result?keyword=${i}&source=web_search_result_notes`:r===`baidu.com`||r.endsWith(`.baidu.com`)?`https://www.baidu.com/s?wd=${i}`:r===`bing.com`||r.endsWith(`.bing.com`)?`https://www.bing.com/search?q=${i}`:r===`zhihu.com`||r.endsWith(`.zhihu.com`)?`https://www.zhihu.com/search?type=content&q=${i}`:r===`bilibili.com`||r.endsWith(`.bilibili.com`)?`https://search.bilibili.com/all?keyword=${i}`:``}function De(e){return`(() => {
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
})()`}async function Oe(e){let t;try{let n=U(e.arguments);switch(e.name){case`open_webpage`:{let e=W(typeof n.url==`string`?n.url:``);if(!e){t={ok:!1,error:`缺少有效的 URL，请提供完整网页地址`};break}if(!/^(https?|file):\/\//i.test(e)){t={ok:!1,error:`仅支持 http://、https:// 或 file:// 地址：`+e};break}if(!H()||!V?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法打开网页`};break}let r=D(`打开网页`);if(!r.ok){t=G(r.error);break}try{await V.sidebar(e),t={ok:!0,data:{mode:`sidebar`,url:e,message:`已在侧边栏浏览器中打开：`+e}}}finally{k(r.generation,`已打开网页`)}break}case`browser_search`:{let e=typeof n.query==`string`?n.query.trim():``,r=typeof n.site_url==`string`?n.site_url.trim():``;if(!e){t={ok:!1,error:`缺少搜索关键词 query`};break}let i=V;if(!H()||!i?.sidebar){t={ok:!1,error:`当前页面不支持侧边栏浏览器，无法搜索网页`};break}let a=r?Te(r):``;if(r&&!/^https?:\/\//i.test(a)){t={ok:!1,error:`site_url 必须是有效的 http:// 或 https:// 站点地址`};break}let o=a?Ee(a,e):``,s=o||a||Ce(e),c=D(a?`站内搜索`:`搜索网页`);if(!c.ok){t=G(c.error);break}try{if(await i.sidebar(s),a&&!o){let n=await i.evalJs(De(e),{waitForIdle:!1}),r=typeof n==`string`?JSON.parse(n):n&&typeof n==`object`?n:{};if(r.ok!==!0){t={ok:!1,error:typeof r.error==`string`?r.error:`站内搜索框提交失败`};break}await new Promise(e=>setTimeout(e,180)),t={ok:!0,data:{mode:`site`,query:e,site_url:a,message:`已在 ${a} 内搜索：${e}`}};break}t={ok:!0,data:{mode:a?`site`:`sidebar`,query:e,site_url:a||void 0,url:s,message:a?`已在站内搜索：${e}`:`已在侧边栏浏览器中搜索：${e}`}}}finally{k(c.generation,`已打开搜索结果`)}break}case`browser_snapshot`:t=await q(`分析页面元素`,I(),{waitForIdle:!0});break;case`browser_read`:t=await q(`阅读页面内容`,_e(),{waitForIdle:!0});break;case`browser_click`:t=await q(`点击页面元素`,R({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0,text:typeof n.text==`string`?n.text.trim():void 0}),{waitForIdle:!1});break;case`browser_type`:{let e=typeof n.text==`string`?n.text:``;if(!e){t={ok:!1,error:`缺少 text 参数`};break}let r=n.submit===!0;t=await q(`输入页面文本`,ge({index:typeof n.index==`number`?n.index:void 0,selector:typeof n.selector==`string`?n.selector:void 0},e,r),{waitForIdle:!1});break}case`browser_eval`:{let e=typeof n.script==`string`?n.script:``;if(!e){t={ok:!1,error:`缺少 script 参数`};break}t=await q(`执行页面脚本`,ve(e),{waitForIdle:!1});break}case`browser_back`:t=await q(`后退一页`,z(`back`));break;case`browser_forward`:t=await q(`前进一页`,z(`forward`));break;case`browser_reload`:t=await q(`刷新页面`,z(`reload`));break;default:t={ok:!1,error:`未知浏览器工具：`+e.name}}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}function ke(e,t){let n=U(t);switch(e){case`open_webpage`:return`打开网页：`+String(n.url??``);case`browser_search`:return`搜索网页：`+String(n.query??``);case`browser_snapshot`:return`分析页面元素`;case`browser_read`:return`阅读页面内容`;case`browser_click`:return`点击元素：`+String(n.text??n.selector??n.index??``);case`browser_type`:return n.submit===!0?`输入并提交文本`:`输入文本`;case`browser_eval`:return`执行脚本`;case`browser_back`:return`后退一页`;case`browser_forward`:return`前进一页`;case`browser_reload`:return`刷新页面`;default:return e}}var Ae=[{type:`function`,function:{name:`terminal_exec`,description:`在用户本机执行命令或内联脚本，并返回标准输出、标准错误和退出码。仅在用户明确要求运行命令、测试、构建或脚本时使用。Windows 命令由 cmd.exe 执行；需要执行 Python、Node.js、PowerShell 等脚本时，优先使用 python -c、node -e、powershell -NoProfile -Command 等内联形式。涉及创建临时脚本、安装依赖、修改项目或可能删除数据时，先说明目的和影响。命令需要用户逐次确认。`,parameters:{type:`object`,properties:{command:{type:`string`,description:`要执行的完整命令。Windows 环境下由 cmd.exe 执行；多步命令需使用客户端当前平台支持的命令连接方式。`},cwd:{type:`string`,description:`可选工作目录。应使用用户指定的项目或输出目录；省略时使用客户端应用目录。`}},required:[`command`]}}}];function je(){return typeof window>`u`||!window.terminalTools?[]:Ae}function Me(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Ne(e){let t;try{let n=window.terminalTools;t=n?await n.tool(e.name,Me(e.arguments)):{ok:!1,error:`终端工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}var Pe=`app-settings`;function J(e){let t=e.route??``;return t.startsWith(`/dialogue`)||t.startsWith(`/chat/characters`)||t.startsWith(`/scenes`)?`dialogue`:t.startsWith(`/recharge`)?`recharge`:e.source.includes(`角色`)||e.source.includes(`创作`)||e.source.includes(`Agent`)?`agent`:`system`}function Y(){try{let e=localStorage.getItem(Pe),t=e?JSON.parse(e):{};return{notifications:t.notifications??!0,sound:t.sound??!1,storyPush:t.storyPush??!0,messagePreview:t.messagePreview??!0}}catch{return{notifications:!0,sound:!1,storyPush:!0,messagePreview:!0}}}function Fe(e){if(typeof e!=`object`||!e)return null;let{title:t,body:n,source:r,route:i,conversationId:a,agentId:o,icon:s}=e;return typeof t!=`string`||!t.trim()?null:{title:t.trim().slice(0,50),body:typeof n==`string`?n.trim().slice(0,120):``,source:typeof r==`string`&&r?r:`系统通知`,route:typeof i==`string`?i:void 0,conversationId:typeof a==`string`&&a?a:void 0,agentId:typeof o==`number`&&o>0?o:void 0,icon:typeof s==`string`&&s?s:void 0}}async function X(e){let t=Fe(e);if(!t)return{ok:!1,code:`error`,message:`消息格式不合法，缺少标题，已忽略`};let n=Y();if(!n.notifications)return{ok:!1,code:`skipped`,message:`消息通知已关闭，可在「系统设置 → 通知」中开启`};if((t.route?.startsWith(`/scenes`)||t.source.includes(`剧情`)||t.source.includes(`角色`))&&!n.storyPush)return{ok:!1,code:`skipped`,message:`剧情更新推送已关闭`};c({type:J(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,...t.route?{route:t.route}:{},...t.agentId?{agent_id:t.agentId}:{},...t.conversationId?{conversation_uuid:t.conversationId}:{}}).catch(()=>{}),s.getState().addNotification({type:J(t),title:t.title,desc:n.messagePreview?t.body||t.source:`你有一条新消息`,route:t.route,conversationId:t.conversationId,agentId:t.agentId,icon:t.icon});let r={title:t.title,body:n.messagePreview?t.body:`你有一条新消息`,source:t.source,route:t.route,icon:t.icon,conversationId:t.conversationId,agentId:t.agentId,silent:!n.sound};if(window.notify)try{if(!await window.notify.isSupported())return Z(r),{ok:!0,code:`fallback`,message:`当前系统不支持原生通知，已改用应用内弹窗`};let e=await window.notify.show(r);return e.ok?{ok:!0,stacked:e.stacked,message:e.stacked?`消息已合并为聚合通知`:`已展示系统通知`}:e.code===`unsupported`?(Z(r),{ok:!0,code:`fallback`,message:`系统通知不可用，已改用应用内弹窗`}):(Z(r),{ok:!1,code:`error`,message:e.message??`通知发送失败`})}catch(e){return Z(r),{ok:!1,code:`error`,message:`通知发送失败：${e instanceof Error?e.message:String(e)}`}}return Z(r),{ok:!0,code:`fallback`,message:`浏览器环境，已使用应用内弹窗`}}var Ie=new Set;function Z(e){Ie.forEach(t=>t(e))}async function Le(){if(!navigator.mediaDevices?.getUserMedia)throw Error(`当前环境不支持摄像头访问`);let e=await navigator.mediaDevices.getUserMedia({audio:!1,video:{facingMode:`user`,width:{ideal:1280},height:{ideal:720}}});try{let t=document.createElement(`video`);t.muted=!0,t.playsInline=!0,t.srcObject=e,await new Promise((e,n)=>{let r=window.setTimeout(()=>n(Error(`等待摄像头画面超时`)),8e3);t.onloadedmetadata=()=>{window.clearTimeout(r),e()},t.onerror=()=>{window.clearTimeout(r),n(Error(`摄像头画面加载失败`))}}),await t.play(),await new Promise(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e())));let n=t.videoWidth||960,r=t.videoHeight||540,i=Math.min(1,960/n),a=Math.max(1,Math.round(n*i)),o=Math.max(1,Math.round(r*i)),s=document.createElement(`canvas`);s.width=a,s.height=o;let c=s.getContext(`2d`);if(!c)throw Error(`无法创建摄像头画布`);return c.drawImage(t,0,0,a,o),{imageDataUrl:s.toDataURL(`image/jpeg`,.82),width:a,height:o}}finally{e.getTracks().forEach(e=>e.stop())}}var Re=new Set([`send_proactive_message`,`create_client_skill`,`write_local_memory`,`camera_look`]),ze=[{type:`function`,function:{name:`camera_look`,description:`在当前桌面客户端调用前置摄像头并抓取一帧画面，让模型看到用户或当前环境。仅在用户明确要求“看看我”“打开摄像头”或同意让你查看画面时调用。调用前会弹出确认；不会录像，抓取一帧后立即关闭摄像头。`,parameters:{type:`object`,properties:{reason:{type:`string`,description:`简短说明为什么需要查看摄像头画面`}}}}},{type:`function`,function:{name:`write_local_memory`,description:`把值得长期记住的信息写成一条「本地记忆」：以 Markdown 存进本机的 Obsidian 记忆库，按当前角色归档。只在用户明确要求记住某件事、或信息明显具有长期陪伴价值时使用。不要记录密码、密钥、身份证号、银行卡等敏感信息。`,parameters:{type:`object`,properties:{title:{type:`string`,description:`一句话标题，不超过 30 字，会作为笔记标题`},content:{type:`string`,description:`记忆正文：写清事实、时间和必要的上下文`},tags:{type:`array`,items:{type:`string`},description:`分类标签，例如 偏好、关系、事件、约定`},importance:{type:`number`,description:`记忆重要度 1–5：1–2 普通、3 一般、4 重要、5 核心`},relatedTo:{type:`array`,items:{type:`string`},description:"可选的关联记忆标题；会写成 Basic Memory 的 `- related_to [[标题]]`"}},required:[`title`,`content`]}}},{type:`function`,function:{name:`send_proactive_message`,description:`在当前客户端对话里主动发送一条助手消息。只在用户明确要求主动联系、提醒或发送消息时使用；消息会立即保存到当前对话并显示给用户。`,parameters:{type:`object`,properties:{content:{type:`string`,description:`要主动发送给用户的完整消息内容`}},required:[`content`]}}},{type:`function`,function:{name:`create_client_skill`,description:`创建并提交一个新的客户端 Skill。创建成功后会同时写入远端 Skill 库，并在客户端安装目录的 skill 文件夹保存 SKILL.md 和 skill.json 本地副本。仅在用户明确要求创建 Skill 时使用。`,parameters:{type:`object`,properties:{name:{type:`string`,description:`Skill 名称，需要唯一`},description:{type:`string`,description:`Skill 的简要说明`},body:{type:`string`,description:`完整的 Skill 指令、触发条件和执行步骤`},category:{type:`string`,description:`Skill 分类，例如 工具、写作、开发`},version:{type:`string`,description:`版本号，默认 1.0.0`},tags:{type:`array`,items:{type:`string`},description:`触发词或标签`}},required:[`name`,`description`,`body`]}}}];function Be(e){try{let t=JSON.parse(e||`{}`);return t&&typeof t==`object`?t:{}}catch{return{}}}function Q(e,t){return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:JSON.stringify(t)}}async function Ve(e,t){let n=Be(e.arguments);if(e.name===`camera_look`)try{let t=y().status===`active`?await w({force:!0}):await Le();return t?{...Q(e,{ok:!0,image_attached:!0,width:t.width,height:t.height,note:`摄像头画面已附加到当前模型请求。请直接描述你看到的内容，不要说需要等待下一条消息。`}),clientImages:[t.imageDataUrl]}:Q(e,{ok:!1,error:`摄像头视觉会话不可用`})}catch(t){return Q(e,{ok:!1,error:t instanceof Error?t.message:`摄像头画面获取失败`})}if(e.name===`write_local_memory`){let r=String(n.title??``).trim(),i=String(n.content??``).trim();if(!r||!i)return Q(e,{ok:!1,error:`标题和正文都不能为空`});let a=typeof window<`u`?window.memoryNotes:void 0;if(!a)return Q(e,{ok:!1,error:`本地记忆仅在桌面客户端可用`});let o=Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[],s=Array.isArray(n.relatedTo)?n.relatedTo.map(e=>String(e).trim()).filter(Boolean):[],c=Math.min(5,Math.max(1,Math.round(Number(n.importance)||3))),l=await a.save({title:r,content:i,tags:o,importance:c,relatedTo:s,agentId:t?.agentId??null,agentName:t?.agentName??``});return l.ok?Q(e,{ok:!0,title:l.data.title,path:l.data.filePath,tags:l.data.tags,importance:l.data.importance,relations:l.data.relations}):Q(e,{ok:!1,error:l.error})}if(e.name===`send_proactive_message`){let r=String(n.content??``).trim();if(!r)return Q(e,{ok:!1,error:`主动消息不能为空`});if(!t?.conversationId)return Q(e,{ok:!1,error:`缺少当前对话，无法主动发送`});let i=await u(t.conversationId,r);if(i.status!==200)return Q(e,{ok:!1,error:i.info||`主动消息发送失败`});if(typeof window<`u`){window.dispatchEvent(new CustomEvent(`proactive-message`,{detail:{id:i.data.message_id,content:i.data.content,conversationUuid:t.conversationId,triggerType:`client`}}));let e=window.__activeConversationUuid;typeof document<`u`&&document.hasFocus()&&e===t.conversationId||X({title:`AI 主动消息`,body:r.slice(0,80),source:`主动对话`,route:`/dialogue`,conversationId:t.conversationId})}return Q(e,{ok:!0,...i.data})}if(e.name===`create_client_skill`){let t=String(n.name??``).trim(),i=String(n.description??``).trim(),a=String(n.body??``).trim();if(!t||!a)return Q(e,{ok:!1,error:`创建 Skill 至少需要 name 和 body`});let o=await r({name:t,description:i,body:a,category:String(n.category??`skill`).trim()||`skill`,version:String(n.version??`1.0.0`).trim()||`1.0.0`,tags:Array.isArray(n.tags)?n.tags.map(e=>String(e).trim()).filter(Boolean):[]});return o.status===200?Q(e,{ok:!0,skill_id:o.data.skill_id,local_path:o.data.local_path,local_save_error:o.data.local_save_error}):Q(e,{ok:!1,error:o.info||`Skill 创建失败`})}return Q(e,{ok:!1,error:`未知客户端操作：${e.name}`})}function He(){return ze}var Ue=new Set([`web_search`,`web_fetch`]),We=new Set([`terminal_exec`]);function Ge(){let e=typeof window<`u`&&!!window.webTools,t=typeof window<`u`&&!!window.desktopTools,n=typeof window<`u`&&!!window.terminalTools;return e||t||n||H()}function $(e){if(!e)return{};try{let t=JSON.parse(e);return t&&typeof t==`object`?t:{}}catch{return{}}}async function Ke(e){let t;try{let n=window.webTools;t=n?await n.tool(e.name,$(e.arguments)):{ok:!1,error:`联网工具仅在桌面客户端可用`}}catch(e){t={ok:!1,error:e instanceof Error?e.message:String(e)}}return{tool_call_id:e.tool_call_id,name:e.name,arguments:e.arguments||`{}`,content:typeof t==`string`?t:JSON.stringify(t)}}async function qe(e,t){let n=t?.supportsInteraction===!0;return a.has(e.name)?o(e,{...t,supportsInteraction:n}):await i(e,{...t,supportsInteraction:n})||(ye.has(e.name)?Oe(e):Re.has(e.name)?Ve(e,t):We.has(e.name)?Ne(e):Ue.has(e.name)?Ke(e):se(e))}function Je(e,t){let n=$(t);switch(e){case`open_webpage`:case`browser_search`:case`browser_snapshot`:case`browser_read`:case`browser_click`:case`browser_type`:case`browser_eval`:case`browser_back`:case`browser_forward`:case`browser_reload`:return ke(e,t);case`web_search`:return`联网搜索：`+String(n.query??``);case`web_fetch`:return`阅读网页：`+String(n.url??``);case`desktop_write_file`:return`写入文件：`+String(n.path??``);case`desktop_read_file`:return`读取文件：`+String(n.path??``);case`terminal_exec`:return`执行命令：`+String(n.command??``);case`send_proactive_message`:return`主动发送消息：`+String(n.content??``).slice(0,80);case`create_client_skill`:return`创建 Skill：`+String(n.name??``);case`write_local_memory`:return`记到本地：`+String(n.title??``);case`camera_look`:return`调用摄像头查看画面`;case`desktop_list_dir`:return`查看目录：`+String(n.path??`桌面目录`);case`desktop_parse_document`:return`解析文件：`+String(n.path??``);case`desktop_now_playing`:return`查看当前播放媒体`;case`desktop_list_roots`:return`查看可用磁盘`;case`desktop_system_info`:return`读取系统信息`;case`ask_user_choice`:return`等待选择：`+String(n.title??n.question??``);case`request_user_approval`:return`等待确认：`+String(n.title??``);default:return e}}export{l as C,b as S,w as _,Y as a,ne as b,B as c,W as d,be as f,ae as g,ue as h,He as i,H as l,fe as m,qe as n,X as o,de as p,Ge as r,je as s,Je as t,Se as u,y as v,C as x,te as y};