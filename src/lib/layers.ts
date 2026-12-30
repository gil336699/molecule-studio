// The browser's Back closes what is open over the drawing (a dialog), one thing at a time, before it leaves the app.
// Each open layer has one history entry. Closing a layer by its own button takes its entry away again, so no Back
// press is ever wasted. The entry's depth is kept in its state, so a reload or a Forward finds the right place.

interface HistoryLike {
  readonly state: unknown
  pushState(state: unknown, unused: string): void
  back(): void
}

export class Layers {
  private open: { id: string; close: () => void }[] = []
  private going = false

  constructor(private browser: () => HistoryLike) {}

  private depth(): number {
    const s = this.browser().state as { layer?: unknown } | null
    return s && typeof s === 'object' && typeof s.layer === 'number' ? s.layer : 0
  }
  private sync() {
    if (this.going) return
    const d = this.depth()
    if (d < this.open.length) {
      this.browser().pushState({ layer: d + 1 }, '')
      this.sync()
    } else if (d > this.open.length) {
      this.going = true
      this.browser().back()
    }
  }

  /** Call once at the start: a reload with a dialog open leaves its entry behind. */
  start() {
    this.sync()
  }
  add(id: string, close: () => void) {
    this.open.push({ id, close })
    this.sync()
  }
  remove(id: string) {
    this.open = this.open.filter((l) => l.id !== id)
    this.sync()
  }
  /** On the window's popstate. */
  popped() {
    const own = this.going
    this.going = false
    if (!own) while (this.open.length > this.depth()) this.open.pop()!.close()
    this.sync()
  }
}
