// Turning the molecule with the pointer or the arrow keys, as quaternion steps about the screen's axes.

/** Turns about the screen's axes: across moves turn about the vertical, up and down about the horizontal. */
export function turn(q: [number, number, number, number], ax: number, ay: number): [number, number, number, number] {
  const angle = Math.hypot(ax, ay)
  if (angle < 1e-9) return q
  // Axis (ay, ax, 0) / angle in screen space; screen y points down, so a drag down tips the front down.
  const s = Math.sin(angle / 2) / angle
  const d: [number, number, number, number] = [ay * s, ax * s, 0, Math.cos(angle / 2)]
  const out = mulQ(d, q)
  const n = Math.hypot(...out) || 1
  return [out[0] / n, out[1] / n, out[2] / n, out[3] / n]
}

export function mulQ(a: [number, number, number, number], b: [number, number, number, number]): [number, number, number, number] {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
}

