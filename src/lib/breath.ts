// How hard someone breathes at the microphone, from 0 to 1. Only the loudness is taken, on this device, some 60 times
// a second; nothing is recorded or sent. It can't tell breath from other sound of the same loudness.

/** Decibels over the room's own noise that count as the start of a breath, and how many more as a full one. */
const START = 10
const FULL = 22

/** Follows a level in dB: learns how loud the room is, and says how far over it a sound is. */
export class BreathMeter {
  private room: number | null = null

  /** `dt` is the time since the last reading, s. */
  read(db: number, dt: number): number {
    if (!Number.isFinite(db)) return 0
    db = Math.max(db, -90)
    if (this.room === null) this.room = db
    // A quieter moment is the room; the room creeps up slowly, so a long breath doesn't become the room.
    else if (db < this.room) this.room += (db - this.room) * Math.min(1, dt * 8)
    else this.room += Math.min(db - this.room, 1.2 * dt)
    return Math.min(1, Math.max(0, (db - this.room - START) / FULL))
  }
}

/** Warmth follows breath as a thing warms: it rises in about a second, and cools slower. */
export function warm(now: number, breath: number, dt: number): number {
  const rate = breath > now ? 1.6 : 0.45
  const next = now + (breath - now) * (1 - Math.exp(-rate * dt))
  // It gets there: at rest it is as drawn, and held warm it has no last trickle of change.
  return Math.abs(breath - next) < 0.004 ? breath : next
}

export interface Microphone {
  /** Its loudness now, dB under full scale. */
  level(): number
  stop(): void
}

/** Asks for the microphone. The browser's clean-up of speech is turned off, since it takes breath for noise. */
export async function listen(): Promise<Microphone> {
  // Made in the click, as Safari wants.
  const audio = new AudioContext()
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    await audio.resume()
  } catch (e) {
    void audio.close()
    throw e
  }
  const ear = audio.createAnalyser()
  ear.fftSize = 2048
  audio.createMediaStreamSource(stream).connect(ear)
  const samples = new Float32Array(ear.fftSize)
  return {
    level() {
      ear.getFloatTimeDomainData(samples)
      let sum = 0
      for (const v of samples) sum += v * v
      return 10 * Math.log10(sum / samples.length)
    },
    stop() {
      for (const t of stream.getTracks()) t.stop()
      void audio.close()
    },
  }
}
