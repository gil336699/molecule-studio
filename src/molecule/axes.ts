// The molecule's own axes, from the spread of its atoms (principal components). They give the drawing views:
// Front looks along the thinnest axis, so the molecule shows its widest face with its longest axis across.

/** Eigenvectors of a symmetric 3 x 3 matrix by Jacobi rotations, sorted by eigenvalue, largest first. */
export function symmetricEigen(m: number[][]): { values: number[]; vectors: number[][] } {
  const a = m.map((r) => r.slice())
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q]
    if (off < 1e-20) break
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-30) continue
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q])
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1)
        const s = t * c
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p]
          const akq = a[k][q]
          a[k][p] = c * akp - s * akq
          a[k][q] = s * akp + c * akq
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k]
          const aqk = a[q][k]
          a[p][k] = c * apk - s * aqk
          a[q][k] = s * apk + c * aqk
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p]
          const vkq = v[k][q]
          v[k][p] = c * vkp - s * vkq
          v[k][q] = s * vkp + c * vkq
        }
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i])
  return { values: order.map((i) => a[i][i]), vectors: order.map((i) => [v[0][i], v[1][i], v[2][i]]) }
}

/** Principal axes of points (xyz triples, already centred or not): longest, middle, shortest, right-handed. */
export function principalAxes(position: Float32Array, count: number): number[][] {
  let cx = 0
  let cy = 0
  let cz = 0
  for (let i = 0; i < count; i++) {
    cx += position[i * 3]
    cy += position[i * 3 + 1]
    cz += position[i * 3 + 2]
  }
  const n = Math.max(1, count)
  cx /= n
  cy /= n
  cz /= n
  const c = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  for (let i = 0; i < count; i++) {
    const d = [position[i * 3] - cx, position[i * 3 + 1] - cy, position[i * 3 + 2] - cz]
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) c[r][k] += d[r] * d[k]
  }
  const { vectors } = symmetricEigen(c)
  const [e1, e2] = vectors
  // Make the frame right-handed: e3 = e1 x e2.
  const e3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  return [e1, e2, e3]
}

export type DrawingView = 'front' | 'side' | 'top' | 'axo'

/**
 * Rotation (quaternion x, y, z, w) that shows a drawing view: Front puts the longest axis across and the middle
 * axis up, looking along the shortest. Side turns it 90 degrees about the vertical, Top 90 degrees about the
 * horizontal, and the axonometric is the isometric corner view.
 */
export function viewRotation(axes: number[][], view: DrawingView): [number, number, number, number] {
  // Rows of the matrix are the axes: it maps each axis onto x, y, z of the screen.
  const front = [axes[0], axes[1], axes[2]]
  let m: number[][]
  if (view === 'front') m = front
  else if (view === 'side') m = [neg(axes[2]), axes[1], axes[0]]
  else if (view === 'top') m = [axes[0], neg(axes[2]), axes[1]]
  else {
    // Isometric: turn 45 degrees about the vertical, then tilt 35.26 degrees toward the viewer.
    const yaw = rotY(-Math.PI / 4)
    const pitch = rotX(Math.asin(1 / Math.sqrt(3)))
    m = mul(pitch, mul(yaw, front))
  }
  return matrixToQuaternion(m)
}

function neg(v: number[]) {
  return v.map((x) => -x)
}
function rotY(a: number) {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c],
  ]
}
function rotX(a: number) {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ]
}
function mul(a: number[][], b: number[][]) {
  return a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]))
}

export function matrixToQuaternion(m: number[][]): [number, number, number, number] {
  const [[m00, m01, m02], [m10, m11, m12], [m20, m21, m22]] = m
  const tr = m00 + m11 + m22
  let x: number, y: number, z: number, w: number
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2
    w = 0.25 * s
    x = (m21 - m12) / s
    y = (m02 - m20) / s
    z = (m10 - m01) / s
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2
    w = (m21 - m12) / s
    x = 0.25 * s
    y = (m01 + m10) / s
    z = (m02 + m20) / s
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2
    w = (m02 - m20) / s
    x = (m01 + m10) / s
    y = 0.25 * s
    z = (m12 + m21) / s
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2
    w = (m10 - m01) / s
    x = (m02 + m20) / s
    y = (m12 + m21) / s
    z = 0.25 * s
  }
  const n = Math.hypot(x, y, z, w) || 1
  return [x / n, y / n, z / n, w / n]
}

/**
 * Rotation that turns `toward` (a direction from the molecule's centre, for example to a ligand) to face the
 * viewer, keeping the molecule's longest axis as level as it can.
 */
export function faceRotation(toward: number[], axes: number[][]): [number, number, number, number] {
  const z = unit(toward)
  // Across: the longest axis with its part along z taken out (the middle axis if they are nearly parallel).
  let across = sub(axes[0], scale(z, dot(axes[0], z)))
  if (Math.hypot(...across) < 0.2) across = sub(axes[1], scale(z, dot(axes[1], z)))
  const x = unit(across)
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]
  return matrixToQuaternion([x, y, z])
}

function dot(a: number[], b: number[]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
function sub(a: number[], b: number[]) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
function scale(a: number[], k: number) {
  return [a[0] * k, a[1] * k, a[2] * k]
}
function unit(a: number[]) {
  const n = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
