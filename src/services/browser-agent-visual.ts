/**
 * Browser-side visual execution layer for agent clicks and typing.
 *
 * The overlay lives inside the guest document so it stays above page content
 * without fighting Electron webview / WebContentsView stacking rules.
 */

const VISUAL_RUNTIME_KEY = '__AI_BROWSER_VISUAL__'

const AGENT_VISUAL_RUNTIME = String.raw`
const __visualKey = '__AI_BROWSER_VISUAL__'
const __sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const __clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const __easeOutCubic = (value) => 1 - Math.pow(1 - value, 3)
const __placeCursor = (state, x, y) => {
  state.x = x
  state.y = y
  state.cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
}
const __ensureVisual = () => {
  const existing = window[__visualKey]
  if (existing && existing.root && existing.root.isConnected) return existing

  const root = document.createElement('div')
  root.setAttribute('data-ai-browser-visual', '')
  root.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'pointer-events:none',
    'overflow:hidden',
    'contain:strict',
    'opacity:0',
    'transition:opacity 160ms ease',
  ].join(';')

  const ring = document.createElement('div')
  ring.style.cssText = [
    'position:absolute',
    'left:0',
    'top:0',
    'width:0',
    'height:0',
    'border:2px solid rgba(37,99,235,.96)',
    'border-radius:6px',
    'box-shadow:0 0 0 2px rgba(255,255,255,.9),0 0 0 6px rgba(37,99,235,.14)',
    'opacity:0',
    'transition:opacity 120ms ease,left 150ms ease,top 150ms ease,width 150ms ease,height 150ms ease',
  ].join(';')

  const pulse = document.createElement('div')
  pulse.style.cssText = [
    'position:absolute',
    'left:0',
    'top:0',
    'width:26px',
    'height:26px',
    'border:2px solid rgba(37,99,235,.86)',
    'border-radius:999px',
    'background:rgba(37,99,235,.24)',
    'opacity:0',
    'transform:translate(-50%,-50%) scale(.25)',
    'transform-origin:center',
  ].join(';')

  const cursor = document.createElement('div')
  cursor.style.cssText = [
    'position:absolute',
    'left:-2px',
    'top:-2px',
    'width:24px',
    'height:28px',
    'will-change:transform',
    'filter:drop-shadow(0 2px 3px rgba(0,0,0,.32))',
  ].join(';')

  const glyph = document.createElement('div')
  glyph.style.cssText = 'width:24px;height:28px;transform-origin:4px 3px;transition:transform 90ms ease'
  glyph.innerHTML =
    '<svg width="24" height="28" viewBox="0 0 24 28" fill="none" aria-hidden="true">' +
    '<path d="M4 2.5L19.2 16.4L11.9 17.2L8.1 24.2L4 2.5Z" fill="#111827" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>' +
    '</svg>'
  cursor.appendChild(glyph)
  root.appendChild(ring)
  root.appendChild(pulse)
  root.appendChild(cursor)
  ;(document.documentElement || document.body).appendChild(root)

  const state = {
    root,
    ring,
    pulse,
    cursor,
    glyph,
    x: Math.max(48, window.innerWidth - 72),
    y: 72,
    cancelled: false,
    active: 0,
    idleTimer: 0,
  }
  window[__visualKey] = state
  __placeCursor(state, state.x, state.y)
  return state
}
const __showVisual = (state) => {
  clearTimeout(state.idleTimer)
  state.root.style.opacity = '1'
}
const __hideSoon = (state) => {
  clearTimeout(state.idleTimer)
  state.idleTimer = setTimeout(() => {
    if (!state.cancelled && state.active === 0) state.root.style.opacity = '0'
  }, 650)
}
const __finishVisual = (state) => {
  state.active = Math.max(0, state.active - 1)
  __hideSoon(state)
}
const __moveCursor = async (state, targetX, targetY, duration) => {
  const fromX = state.x
  const fromY = state.y
  const startedAt = performance.now()
  const movement = Math.max(1, duration || 220)

  while (true) {
    if (state.cancelled) return
    const progress = Math.min(1, (performance.now() - startedAt) / movement)
    const eased = __easeOutCubic(progress)
    __placeCursor(
      state,
      fromX + (targetX - fromX) * eased,
      fromY + (targetY - fromY) * eased,
    )
    if (progress >= 1) return
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}
const __prepareVisualTarget = async (element, state) => {
  const before = element.getBoundingClientRect()
  const needsScroll =
    before.top < 72 ||
    before.bottom > window.innerHeight - 36 ||
    before.left < 28 ||
    before.right > window.innerWidth - 28

  if (needsScroll) {
    try {
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    } catch {
      element.scrollIntoView()
    }
    await __sleep(320)
  }

  const rect = element.getBoundingClientRect()
  const x = __clamp(rect.left + rect.width / 2, 12, window.innerWidth - 12)
  const y = __clamp(rect.top + rect.height / 2, 12, window.innerHeight - 12)

  state.ring.style.left = Math.max(2, rect.left - 4) + 'px'
  state.ring.style.top = Math.max(2, rect.top - 4) + 'px'
  state.ring.style.width = Math.max(12, rect.width + 8) + 'px'
  state.ring.style.height = Math.max(12, rect.height + 8) + 'px'
  state.ring.style.opacity = '1'

  const distance = Math.hypot(x - state.x, y - state.y)
  await __moveCursor(state, x, y, Math.min(300, 170 + distance * 0.18))
  return { x, y }
}
const __pressCursor = async (state) => {
  state.glyph.style.transform = 'scale(.86)'
  await __sleep(55)
  state.glyph.style.transform = 'scale(1)'
  state.glyph.style.transform = ''
}
const __pulseAt = (state, x, y) => {
  state.pulse.style.transition = 'none'
  state.pulse.style.left = x + 'px'
  state.pulse.style.top = y + 'px'
  state.pulse.style.opacity = '.9'
  state.pulse.style.transform = 'translate(-50%,-50%) scale(.25)'
  requestAnimationFrame(() => {
    state.pulse.style.transition =
      'transform 360ms cubic-bezier(.16,1,.3,1),opacity 360ms ease'
    state.pulse.style.opacity = '0'
    state.pulse.style.transform = 'translate(-50%,-50%) scale(1.65)'
  })
}
const __dispatchPointer = (element, type, x, y) => {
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
    buttons: type === 'mousedown' ? 1 : 0,
  }
  try {
    element.dispatchEvent(new PointerEvent(type, pointerInit))
  } catch {
    /* PointerEvent may be unavailable on unusual pages. */
  }
  const mouseType = type === 'pointerdown' ? 'mousedown' : 'mouseup'
  element.dispatchEvent(new MouseEvent(mouseType, mouseInit))
}
`

export const CANCEL_BROWSER_VISUAL_SCRIPT = `(() => {
  const state = window['${VISUAL_RUNTIME_KEY}']
  if (!state) return JSON.stringify({ ok: true, data: { cancelled: false } })
  state.cancelled = true
  state.active = 0
  clearTimeout(state.idleTimer)
  state.root.style.opacity = '0'
  state.ring.style.opacity = '0'
  state.pulse.style.opacity = '0'
  return JSON.stringify({ ok: true, data: { cancelled: true } })
})()`

export function buildAgentClickScript(
  elementExpression: string,
  maxSnippetLength: number,
): string {
  return `(async () => {
${AGENT_VISUAL_RUNTIME}
  try {
    const el = ${elementExpression}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }
    const visual = __ensureVisual()
    visual.cancelled = false
    visual.active += 1
    __showVisual(visual)
    try {
      const point = await __prepareVisualTarget(el, visual)
      if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
      await __pressCursor(visual)
      if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
      __dispatchPointer(el, 'pointerdown', point.x, point.y)
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* Ignore focus failures for non-focusable targets. */
      }
      __pulseAt(visual, point.x, point.y)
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
      await __sleep(90)
      visual.ring.style.opacity = '0'
      const text = (el.innerText || el.value || el.getAttribute('aria-label') || '')
        .toString().replace(/\\s+/g, ' ').trim().slice(0, ${maxSnippetLength})
      return JSON.stringify({ ok: true, data: { tag: el.tagName.toLowerCase(), text } })
    } finally {
      __finishVisual(visual)
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }
})()`
}

export function buildAgentTypeScript(
  elementExpression: string,
  text: string,
): string {
  return `(async () => {
${AGENT_VISUAL_RUNTIME}
  try {
    const el = ${elementExpression}
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return JSON.stringify({ ok: false, error: 'Target element was not found. Run browser_snapshot first.' })
    }
    const visual = __ensureVisual()
    visual.cancelled = false
    visual.active += 1
    __showVisual(visual)
    try {
      const point = await __prepareVisualTarget(el, visual)
      if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
      await __pressCursor(visual)
      if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
      try {
        if (typeof el.focus === 'function') el.focus({ preventScroll: true })
      } catch {
        /* React/Vue controlled inputs still receive the value setter below. */
      }
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
        return JSON.stringify({ ok: false, error: 'Target is not a text input or textarea.' })
      }

      const characters = Array.from(${JSON.stringify(text)})
      const chunkSize = Math.max(1, Math.ceil(characters.length / 36))
      const delay = characters.length <= 36 ? 34 : 18
      const prototype =
        el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value')
      const setter = descriptor && descriptor.set
      let value = ''

      for (let index = 0; index < characters.length; index += chunkSize) {
        if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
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

      if (visual.cancelled) return JSON.stringify({ ok: false, cancelled: true })
      el.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
      visual.ring.style.opacity = '0'
      return JSON.stringify({
        ok: true,
        data: { tag: el.tagName.toLowerCase(), length: characters.length },
      })
    } finally {
      __finishVisual(visual)
    }
  } catch (error) {
    return JSON.stringify({ ok: false, error: String((error && error.message) || error) })
  }
})()`
}
