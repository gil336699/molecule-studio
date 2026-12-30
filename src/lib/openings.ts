// Opening a molecule takes time (a download, a big file). Only the opening asked for last may replace the drawing,
// and only after asking if the user has worked on the drawing since.

export interface Opening {
  n: number
  edits: number
}

export class Openings {
  private n = 0
  private edits = 0

  begin(): Opening {
    return { n: ++this.n, edits: this.edits }
  }
  /** The user changed the drawing. */
  edited() {
    this.edits++
  }
  /** Whether nothing else was asked for since. */
  isLatest(o: Opening) {
    return o.n === this.n
  }
  /** Whether the drawing was changed after this opening was asked for. */
  hasNewWork(o: Opening) {
    return o.edits !== this.edits
  }
}
