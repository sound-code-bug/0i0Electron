import { describe, expect, it } from 'vitest'
import {
  CANCEL_BROWSER_VISUAL_SCRIPT,
  buildAgentClickScript,
  buildAgentTypeScript,
} from './browser-agent-visual'

class FakeElement {
  tagName = 'DIV'
  innerText = ''
  isConnected = true
  style: Record<string, string> = {}
  children: FakeElement[] = []
  attributes: Record<string, string> = {}
  events: string[] = []
  clicks = 0

  appendChild(child: FakeElement) {
    this.children.push(child)
    return child
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value
  }

  getAttribute(name: string) {
    return this.attributes[name] ?? null
  }

  getBoundingClientRect() {
    return { left: 80, top: 80, right: 180, bottom: 120, width: 100, height: 40 }
  }

  scrollIntoView() {}

  focus() {}

  click() {
    this.clicks += 1
    this.events.push('click')
  }

  dispatchEvent(event: { type: string }) {
    this.events.push(event.type)
    return true
  }
}

class FakeInputElement extends FakeElement {
  override tagName = 'INPUT'
  _value = ''

  get value() {
    return this._value
  }

  set value(value: string) {
    this._value = value
  }
}

class FakeContentEditableElement extends FakeElement {
  override tagName = 'DIV'
  isContentEditable = true
  textContent = ''
}

class FakeTextareaElement extends FakeElement {
  override tagName = 'TEXTAREA'
}

class FakeEvent {
  type: string

  constructor(type: string) {
    this.type = type
  }
}

function createVisualTestContext(deferFrames = false) {
  const documentElement = new FakeElement()
  const document = {
    body: new FakeElement(),
    documentElement,
    createElement() {
      return new FakeElement()
    },
  }
  let pendingMotion:
    | {
        resolve: (value: { ok: boolean; cancelled: boolean; x: number; y: number }) => void
      }
    | null = null
  const window = {
    innerWidth: 1200,
    innerHeight: 800,
  } as Record<string, unknown> & { innerWidth: number; innerHeight: number }
  const cursor = {
    cancelled: false,
    state: 'idle',
    pulses: 0,
    targets: 0,
    position: { x: 120, y: 120 },
    paths: [] as Array<Array<{ x: number; y: number }>>,
    ensure() {
      return true
    },
    setState(state: string) {
      this.state = state
    },
    showTarget() {
      this.targets += 1
    },
    hideTarget() {
      this.targets -= 1
    },
    pulse() {
      this.pulses += 1
    },
    movePath(points: Array<{ x: number; y: number }>) {
      this.paths.push(points)
      this.position = points[points.length - 1] ?? this.position
      if (!deferFrames) {
        return Promise.resolve({
          ok: true,
          cancelled: this.cancelled,
          ...this.position,
        })
      }
      return new Promise<{ ok: boolean; cancelled: boolean; x: number; y: number }>(
        (resolve) => {
          pendingMotion = { resolve }
        },
      )
    },
    cancel() {
      this.cancelled = true
      pendingMotion?.resolve({
        ok: false,
        cancelled: true,
        ...this.position,
      })
      pendingMotion = null
    },
  }
  window.__AGENT_VISIBLE_CURSOR__ = cursor
  let now = 0
  const frames: Array<(time: number) => void> = []

  const flushFrames = async () => {
    for (let index = 0; index < 300 && frames.length > 0; index += 1) {
      now += 20
      const callback = frames.shift()
      callback?.(now)
      await Promise.resolve()
    }
  }

  const run = async (script: string, element: FakeElement) => {
    const runner = new Function(
      'window',
      'document',
      'requestAnimationFrame',
      'performance',
      'setTimeout',
      'clearTimeout',
      'Event',
      'InputEvent',
      'PointerEvent',
      'MouseEvent',
      'KeyboardEvent',
      'HTMLInputElement',
      'HTMLTextAreaElement',
      '__target',
      `return (${script})`,
    )
    const result = runner(
      window,
      document,
      (callback: (time: number) => void) => {
        if (deferFrames) {
          frames.push(callback)
          return frames.length
        }
        now += 20
        callback(now)
        return 1
      },
      { now: () => now },
      (callback: () => void) => {
        callback()
        return 1
      },
      () => {},
      FakeEvent,
      FakeEvent,
      FakeEvent,
      FakeEvent,
      FakeEvent,
      FakeInputElement,
      FakeTextareaElement,
      element,
    )
    return (await result) as string
  }

  return { document, documentElement, flushFrames, run, window }
}

describe('browser visual executor', () => {
  it('moves the cursor layer and emits pointer feedback before clicking', async () => {
    const context = createVisualTestContext()
    const target = new FakeElement()

    const raw = await context.run(
      buildAgentClickScript('__target', 80),
      target,
    )

    expect(JSON.parse(raw), raw).toMatchObject({ ok: true, data: { tag: 'div' } })
    expect(target.clicks).toBe(1)
    expect(target.events).toContain('pointerdown')
    expect(target.events).toContain('mousedown')
    expect(target.events).toContain('click')
    expect(target.events).toContain('mouseup')
    expect(context.window.__AGENT_VISIBLE_CURSOR__).toMatchObject({
      state: 'idle',
      pulses: 1,
      targets: 0,
    })
  })

  it('types through the controlled-input setter and emits input events', async () => {
    const context = createVisualTestContext()
    const target = new FakeInputElement()

    const raw = await context.run(buildAgentTypeScript('__target', 'AI'), target)

    expect(JSON.parse(raw), raw).toMatchObject({
      ok: true,
      data: { tag: 'input', length: 2 },
    })
    expect(target.value).toBe('AI')
    expect(target.events.filter((event) => event === 'input')).toHaveLength(2)
    expect(target.events).toContain('change')
  })

  it('presses Enter after typing when submit is requested', async () => {
    const context = createVisualTestContext()
    const target = new FakeInputElement()

    const raw = await context.run(
      buildAgentTypeScript('__target', '风光', true),
      target,
    )

    expect(JSON.parse(raw), raw).toMatchObject({
      ok: true,
      data: { tag: 'input', length: 2, submitted: true },
    })
    expect(target.events).toContain('keydown')
    expect(target.events).toContain('keypress')
    expect(target.events).toContain('keyup')
  })

  it('supports contenteditable editors used by comment boxes', async () => {
    const context = createVisualTestContext()
    const target = new FakeContentEditableElement()

    const raw = await context.run(
      buildAgentTypeScript('__target', '风景很好', true),
      target,
    )

    expect(JSON.parse(raw), raw).toMatchObject({
      ok: true,
      data: { editable: true, length: 4, submitted: true },
    })
    expect(target.textContent).toBe('风景很好')
    expect(target.events).toContain('input')
  })

  it('marks an in-flight visual action as cancelled on user takeover', async () => {
    const context = createVisualTestContext(true)
    const target = new FakeElement()
    const clickPromise = context.run(buildAgentClickScript('__target', 80), target)
    await Promise.resolve()

    const raw = await context.run(CANCEL_BROWSER_VISUAL_SCRIPT, target)
    const state = context.window.__AGENT_VISIBLE_CURSOR__ as {
      cancelled: boolean
      state: string
    }

    expect(JSON.parse(raw), raw).toMatchObject({
      ok: true,
      data: { cancelled: true },
    })
    expect(state.cancelled).toBe(true)
    expect(state.state).toBe('idle')

    await context.flushFrames()
    const clickResult = JSON.parse(await clickPromise) as {
      ok: boolean
      cancelled?: boolean
    }
    expect(clickResult).toMatchObject({ ok: false, cancelled: true })
    expect(target.clicks).toBe(0)
  })
})
