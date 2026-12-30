import { describe, expect, it } from 'vitest'
import { typedNumber } from './typedNumber'

describe('a number typed key by key', () => {
  it('takes nothing until the number is one the box allows, then takes it', () => {
    expect(['3', '30', '300'].map((t) => typedNumber(t, 36, 2400))).toEqual([null, null, 300])
    expect(['', ' ', '-', 'x', '2401'].map((t) => typedNumber(t, 36, 2400))).toEqual([null, null, null, null, null])
    expect(typedNumber('85.5', 1, Infinity)).toBe(85.5)
  })
})
