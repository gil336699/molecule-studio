// The sheet's furniture, as on gil336699.github.io: zone marks round the edges and the app's mark.
import { useLayoutEffect, useState, type RefObject } from 'react'
import { fieldEdges, NOMINAL_PX_PER_MM, zoneLetter } from '../lib/zones'

/** Zone strips round the sheet, refilled when it changes size. */
export function ZoneStrips({ sheet }: { sheet: RefObject<HTMLElement | null> }) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [sheet])
  return (
    <>
      {(['top', 'right', 'bottom', 'left'] as const).map((edge) => {
        const across = edge === 'top' || edge === 'bottom'
        const length = across ? size.w : size.h
        const edges = fieldEdges(length / NOMINAL_PX_PER_MM).map((v) => v * NOMINAL_PX_PER_MM)
        return (
          <div key={edge} className="zone-strip" data-edge={edge} aria-hidden="true">
            {edges.slice(0, -1).map((start, i) => (
              <span key={i} style={across ? { left: start, width: edges[i + 1] - start } : { top: start, height: edges[i + 1] - start }}>
                {across ? i + 1 : zoneLetter(i)}
              </span>
            ))}
            {length > 0 && <i className="centre" style={across ? { left: length / 2 } : { top: length / 2 }} />}
          </div>
        )
      })}
    </>
  )
}

/**
 * The app's mark: three atoms drawn as a technical drawing would, the front one whole and the two behind it cut by
 * its outline, in a square frame like Gil's logo.
 */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="1.25" y="1.25" width="37.5" height="37.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M15.7 18.74 A8 8 0 1 1 26.97 15.92" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16.96 30.67 A7 7 0 1 1 14.53 20.96" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="23" cy="24" r="9" fill="none" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  )
}
