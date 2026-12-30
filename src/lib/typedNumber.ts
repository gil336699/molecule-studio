/** What a number box holds: the number, or null while the text isn't one the box can take (empty, or half typed). */
export function typedNumber(text: string, min: number, max: number): number | null {
  if (!text.trim()) return null
  const v = Number(text)
  return Number.isFinite(v) && v >= min && v <= max ? v : null
}
