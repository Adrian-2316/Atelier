/** 4x4 matrices are stored column by column, as WebGL expects. */
export type Mat4 = Float32Array
export type Vec3 = [number, number, number]

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!
  return o
}

export function perspective(fov: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fov / 2)
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0])
}

export function ortho(half: number, near: number, far: number): Mat4 {
  return new Float32Array([1 / half, 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1])
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

export function lookAt(eye: Vec3, at: Vec3, up: Vec3): Mat4 {
  const z = unit(sub(eye, at)), x = unit(cross(up, z)), y = cross(z, x)
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])
}

/** Applies a matrix to a point, including the perspective divide. */
export function transform(m: Mat4, [x, y, z]: Vec3): Vec3 & { w?: number } {
  const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!
  return [(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w, (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w, (m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) / w]
}

/** Gauss-Jordan elimination with row swaps. */
export function invert(m: Mat4): Mat4 {
  const a = Array.from(m), o = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  for (let i = 0; i < 4; i++) {
    let p = i
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r * 4 + i]!) > Math.abs(a[p * 4 + i]!)) p = r
    for (let c = 0; c < 4; c++) {
      ;[a[i * 4 + c], a[p * 4 + c]] = [a[p * 4 + c]!, a[i * 4 + c]!]
      ;[o[i * 4 + c], o[p * 4 + c]] = [o[p * 4 + c]!, o[i * 4 + c]!]
    }
    const d = a[i * 4 + i]!
    for (let c = 0; c < 4; c++) { a[i * 4 + c]! /= d; o[i * 4 + c]! /= d }
    for (let r = 0; r < 4; r++) {
      if (r === i) continue
      const f = a[r * 4 + i]!
      for (let c = 0; c < 4; c++) { a[r * 4 + c]! -= f * a[i * 4 + c]!; o[r * 4 + c]! -= f * o[i * 4 + c]! }
    }
  }
  return new Float32Array(o)
}
