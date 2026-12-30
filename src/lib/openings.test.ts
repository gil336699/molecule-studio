import { describe, expect, it } from 'vitest'
import { Openings } from './openings'

describe('openings that overlap', () => {
  it('lets only the last one asked for replace the drawing', () => {
    const o = new Openings()
    const slow = o.begin()
    const quick = o.begin()
    expect(o.isLatest(quick)).toBe(true)
    expect(o.isLatest(slow)).toBe(false)
  })
  it('knows of work done since, and not of work before', () => {
    const o = new Openings()
    o.edited()
    const a = o.begin()
    expect(o.hasNewWork(a)).toBe(false)
    o.edited()
    expect(o.hasNewWork(a)).toBe(true)
  })
})
