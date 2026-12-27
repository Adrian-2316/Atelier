import { bounds } from '../../../shared/plan.ts'
import type { Floor, Point } from '../../../shared/types.ts'
import type { Mesh } from './house.ts'
import { CUT } from './house.ts'
import { invert, lookAt, multiply, ortho, perspective, transform, unit } from './math.ts'
import type { Mat4, Vec3 } from './math.ts'

export interface Light { ground: Vec3; sky: number; sun: number; lamp: Vec3 }

const VERTEX = `#version 300 es
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec4 paint;
uniform mat4 view, sunView;
out vec3 n; out vec4 colour; out vec3 inSun; out float height;
void main() { n = normal; colour = paint; height = position.y; vec4 s = sunView * vec4(position + normal * 0.03, 1.0); inSun = s.xyz * 0.5 + 0.5; gl_Position = view * vec4(position, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 n; in vec4 colour; in vec3 inSun; in float height;
uniform vec3 sunDirection, lamp; uniform float sky, sun, alpha; uniform sampler2DShadow shadows;
out vec4 result;
void main() {
  vec3 m = normalize(n);
  float open = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) open += texture(shadows, vec3(inSun.xy + vec2(x, y) / 2048.0 * 1.4, inSun.z - 0.0015));
  float light = sky * (0.88 + 0.12 * m.y - 0.07 * m.x) + sun * max(dot(m, sunDirection), 0.0) * open / 9.0;
  vec3 c = colour.rgb * light;
  c += colour.a * lamp * (0.65 - 0.2 * clamp(height, 0.0, 1.0));
  result = vec4(c, alpha);
}`

const SHADOW_VERTEX = `#version 300 es
layout(location=0) in vec3 position; uniform mat4 sunView; void main() { gl_Position = sunView * vec4(position, 1.0); }`
const SHADOW_FRAGMENT = `#version 300 es
precision lowp float; void main() {}`

const GROUND_VERTEX = `#version 300 es
layout(location=0) in vec3 position; uniform mat4 view, sunView; out vec3 inSun;
void main() { inSun = (sunView * vec4(position, 1.0)).xyz * 0.5 + 0.5; gl_Position = view * vec4(position, 1.0); }`
const GROUND_FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow; in vec3 inSun; uniform vec3 ground; uniform sampler2DShadow shadows; out vec4 result;
void main() {
  float open = 0.0;
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) open += texture(shadows, vec3(inSun.xy + vec2(x, y) / 2048.0 * 2.0, inSun.z - 0.001));
  bool outside = any(lessThan(inSun.xy, vec2(0.0))) || any(greaterThan(inSun.xy, vec2(1.0)));
  result = vec4(ground * (outside ? 1.0 : mix(0.84, 1.0, open / 25.0)), 1.0);
}`

const SUN: Vec3 = unit([-0.55, 1, -0.35])
const FOV = 0.6
const SHADOW_SIZE = 2048
export const HOME_YAW = 0.42
const HOME_PITCH = 0.92
const TOP_PITCH = 1.55

/** Draws the house, turns it, and tells the page where things are on screen. Draws only when something changed. */
export class View {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  light: Light
  onFrame: (project: (p: Vec3) => { x: number; y: number }) => void = () => {}
  yaw = HOME_YAW
  pitch = HOME_PITCH
  zoom = 1
  pan: Point = [0, 0]
  private house: WebGLProgram
  private shadow: WebGLProgram
  private ground: WebGLProgram
  private buffers: Record<'solid' | 'glass' | 'plane', { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; count: number }>
  private depth: { frame: WebGLFramebuffer; map: WebGLTexture }
  private box = { x0: 0, y0: 0, x1: 10, y1: 8 }
  private fit = 20
  private pending = 0
  private matrix: Mat4 = new Float32Array(16)
  private size = { w: 0, h: 0 }
  private observer: ResizeObserver
  private stale = true

  constructor(canvas: HTMLCanvasElement, light: Light) {
    const gl = canvas.getContext('webgl2', { antialias: true })
    if (!gl) throw new Error('This browser has no WebGL 2.')
    this.canvas = canvas
    this.gl = gl
    this.light = light
    this.house = this.program(VERTEX, FRAGMENT)
    this.shadow = this.program(SHADOW_VERTEX, SHADOW_FRAGMENT)
    this.ground = this.program(GROUND_VERTEX, GROUND_FRAGMENT)
    this.buffers = { solid: this.buffer(true), glass: this.buffer(true), plane: this.buffer(false) }
    this.depth = this.shadowMap()
    this.observer = new ResizeObserver(() => { this.measure(); this.draw() })
    this.observer.observe(canvas)
    this.measure()
  }

  destroy() {
    this.observer.disconnect()
    cancelAnimationFrame(this.pending)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  frame(floor: Floor) {
    this.box = bounds(floor)
    this.measure()
    this.draw()
  }

  setMesh(mesh: Mesh) {
    const { gl } = this
    for (const key of ['solid', 'glass'] as const) {
      const b = this.buffers[key]
      gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo)
      gl.bufferData(gl.ARRAY_BUFFER, mesh[key], gl.DYNAMIC_DRAW)
      b.count = mesh[key].length / 10
    }
    this.stale = true
    this.draw()
  }

  setLight(light: Light) { this.light = light; this.draw() }

  reset() { this.yaw = HOME_YAW; this.pitch = HOME_PITCH; this.zoom = 1; this.pan = [0, 0]; this.draw() }
  fromAbove() { this.yaw = 0; this.pitch = TOP_PITCH; this.zoom = 1; this.pan = [0, 0]; this.draw() }
  turn(dx: number, dy: number) {
    this.yaw += dx
    this.pitch = Math.min(TOP_PITCH, Math.max(0.35, this.pitch + dy))
    this.draw()
  }
  scale(factor: number) { this.zoom = Math.min(5, Math.max(0.5, this.zoom * factor)); this.draw() }
  slide(dx: number, dy: number) {
    const k = (this.distance() * Math.tan(FOV / 2) * 2) / this.size.h
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw)
    const limit = Math.max(this.box.x1 - this.box.x0, this.box.y1 - this.box.y0)
    const x = this.pan[0] - (dx * c + dy * s) * k, y = this.pan[1] - (-dx * s + dy * c) * k
    this.pan = [Math.max(-limit, Math.min(limit, x)), Math.max(-limit, Math.min(limit, y))]
    this.draw()
  }

  draw() {
    if (!this.pending) this.pending = requestAnimationFrame(() => { this.pending = 0; this.render() })
  }

  /** The point of the floor under a point of the screen. */
  pick(clientX: number, clientY: number): Point | null {
    const r = this.canvas.getBoundingClientRect()
    const x = ((clientX - r.left) / r.width) * 2 - 1, y = 1 - ((clientY - r.top) / r.height) * 2
    const back = invert(this.matrix)
    const a = transform(back, [x, y, -1]), b = transform(back, [x, y, 1])
    const t = a[1] / (a[1] - b[1])
    return Number.isFinite(t) && t > 0 ? [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t] : null
  }

  private distance() { return this.fit / this.zoom }
  private middle(): Vec3 { return [(this.box.x0 + this.box.x1) / 2, 0.3, (this.box.y0 + this.box.y1) / 2] }

  private camera(distance: number, pan: Point): Mat4 {
    const [mx, my, mz] = this.middle()
    const at: Vec3 = [mx + pan[0], my, mz + pan[1]]
    const flat = Math.cos(this.pitch) * distance
    const eye: Vec3 = [at[0] + Math.sin(this.yaw) * flat, at[1] + Math.sin(this.pitch) * distance, at[2] + Math.cos(this.yaw) * flat]
    const up: Vec3 = [-Math.sin(this.yaw) * Math.sin(this.pitch), Math.cos(this.pitch), -Math.cos(this.yaw) * Math.sin(this.pitch)]
    return multiply(perspective(FOV, this.size.w / this.size.h, 0.5, distance + 200), lookAt(eye, at, up))
  }

  private measure() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    if (!w || !h) return
    this.size = { w, h }
    const ratio = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(w * ratio)
    this.canvas.height = Math.round(h * ratio)
    // Move back until the whole house fits, from the two angles that people start with.
    const { yaw, pitch } = this, { x0, y0, x1, y1 } = this.box
    this.fit = 4
    for (const [a, p] of [[HOME_YAW, HOME_PITCH], [0, TOP_PITCH]] as const) {
      this.yaw = a; this.pitch = p
      const fits = () => {
        const m = this.camera(this.fit, [0, 0])
        return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every(([x, z]) => [0, CUT].every(y => { const q = transform(m, [x!, y, z!]); return Math.abs(q[0]) < 0.9 && Math.abs(q[1]) < 0.86 }))
      }
      while (!fits() && this.fit < 2000) this.fit *= 1.04
    }
    this.yaw = yaw; this.pitch = pitch
  }

  /** The sun's view of the house, used to cast shadows. */
  private sunView(): Mat4 {
    const m = this.middle(), r = Math.hypot(this.box.x1 - this.box.x0, this.box.y1 - this.box.y0) / 2 + 2
    return multiply(ortho(r, 0, r * 4), lookAt([m[0] + SUN[0] * r * 2, m[1] + SUN[1] * r * 2, m[2] + SUN[2] * r * 2], m, [0, 0, -1]))
  }

  /** Redraws the shadows if the mesh changed, then the ground, the house and the glass. */
  private render() {
    const { gl } = this
    if (!this.size.w || gl.isContextLost()) return
    const sun = this.sunView()
    if (this.stale) {
      this.stale = false
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.depth.frame)
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.DEPTH_TEST)
      gl.useProgram(this.shadow)
      this.set(this.shadow, 'sunView', sun)
      this.paint('solid')
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      const m = this.middle(), s = 400, y = -0.18
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.plane.vbo)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-s, -s, s, -s, s, s, -s, -s, s, s, -s, s].flatMap((v, i, all) => (i % 2 ? [] : [m[0] + v, y, m[2] + all[i + 1]!]))), gl.STATIC_DRAW)
      this.buffers.plane.count = 6
    }
    this.matrix = this.camera(this.distance(), this.pan)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clearColor(...this.light.ground, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)

    gl.useProgram(this.ground)
    this.set(this.ground, 'view', this.matrix)
    this.set(this.ground, 'sunView', sun)
    this.set(this.ground, 'ground', this.light.ground)
    this.paint('plane')

    gl.useProgram(this.house)
    this.set(this.house, 'view', this.matrix)
    this.set(this.house, 'sunView', sun)
    this.set(this.house, 'sunDirection', SUN)
    this.set(this.house, 'lamp', this.light.lamp)
    this.set(this.house, 'sky', this.light.sky)
    this.set(this.house, 'sun', this.light.sun)
    this.set(this.house, 'alpha', 1)
    this.paint('solid')
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE)
    gl.depthMask(false)
    this.set(this.house, 'alpha', 0.5)
    this.paint('glass')
    gl.depthMask(true)
    gl.disable(gl.BLEND)

    this.onFrame(p => { const q = transform(this.matrix, p); return { x: ((q[0] + 1) / 2) * this.size.w, y: ((1 - q[1]) / 2) * this.size.h } })
  }

  private paint(key: 'solid' | 'glass' | 'plane') {
    const b = this.buffers[key]
    this.gl.bindVertexArray(b.vao)
    this.gl.drawArrays(this.gl.TRIANGLES, 0, b.count)
  }

  private set(p: WebGLProgram, name: string, v: number | Vec3 | Mat4) {
    const { gl } = this, at = gl.getUniformLocation(p, name)
    if (typeof v === 'number') gl.uniform1f(at, v)
    else if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!)
    else gl.uniformMatrix4fv(at, false, v as Float32Array)
  }

  private program(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this, p = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader error')
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'Shader error')
    return p
  }

  private buffer(full: boolean) {
    const { gl } = this, vao = gl.createVertexArray()!, vbo = gl.createBuffer()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    const parts = full ? [3, 3, 4] : [3]
    let offset = 0
    parts.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, full ? 40 : 12, offset)
      offset += n * 4
    })
    return { vao, vbo, count: 0 }
  }

  private shadowMap() {
    const { gl } = this, map = gl.createTexture()!, frame = gl.createFramebuffer()!
    gl.bindTexture(gl.TEXTURE_2D, map)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0)
    gl.drawBuffers([gl.NONE])
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { frame, map }
  }
}
