import { describe, expect, it } from 'vitest'
import { Layers } from './layers'

/** A history that goes back a moment later, as a browser's does. */
function browser(start: unknown[] = [null]) {
  const entries = [...start]
  let at = entries.length - 1
  const queue: (() => void)[] = []
  const h = {
    left: false,
    get state() {
      return entries[at]
    },
    pushState(s: unknown) {
      entries.splice(at + 1)
      entries.push(s)
      at++
    },
    back() {
      queue.push(() => go(-1))
    },
  }
  const layers = new Layers(() => h)
  const go = (d: number) => {
    if (at + d < 0) {
      h.left = true
      return
    }
    at = Math.min(entries.length - 1, at + d)
    layers.popped()
  }
  const settle = () => {
    while (queue.length) queue.shift()!()
  }
  const press = (d: number) => {
    go(d)
    settle()
  }
  return { layers, h, press, settle, at: () => at }
}

describe('Back closes what is open first', () => {
  it('closes one layer at a time, then leaves', () => {
    const { layers, h, press } = browser()
    const closed: string[] = []
    layers.add('drop', () => closed.push('drop'))
    layers.add('help', () => closed.push('help'))
    press(-1)
    expect(closed).toEqual(['help'])
    press(-1)
    expect(closed).toEqual(['help', 'drop'])
    expect(h.left).toBe(false)
    press(-1)
    expect(h.left).toBe(true)
  })
  it('wastes no Back press after a layer is closed by its own button', () => {
    const { layers, h, press, settle } = browser()
    layers.add('help', () => {})
    layers.remove('help')
    settle()
    press(-1)
    expect(h.left).toBe(true)
  })
  it('keeps a layer opened while the last one’s entry is still going', () => {
    const { layers, press, settle, at } = browser()
    let closed = 0
    layers.add('help', () => {})
    layers.remove('help')
    layers.add('confirm', () => closed++)
    settle()
    expect(closed).toBe(0)
    expect(at()).toBe(1)
    press(-1)
    expect(closed).toBe(1)
  })
  it('goes back once for each layer when two close together, and no further', () => {
    const { layers, h, settle, at } = browser()
    layers.add('drop', () => {})
    layers.add('confirm', () => {})
    layers.remove('confirm')
    layers.remove('drop')
    settle()
    expect(at()).toBe(0)
    expect(h.left).toBe(false)
  })
  it('clears an entry left by a reload, and by Forward', () => {
    const { layers, press, settle, at } = browser([null, { layer: 1 }])
    layers.start()
    settle()
    expect(at()).toBe(0)
    press(1)
    expect(at()).toBe(0)
  })
})
