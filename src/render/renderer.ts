// The illustration engine: draws a DrawList with a Recipe, on screen or to an image of any size.
// Plain TypeScript and three.js, with no React, so other apps can use it as it is.
import * as THREE from 'three'
import type { DrawList } from '../molecule/appearance'
import { hexToRgb, type Recipe } from '../illustrate/recipe'
import { featureOf, LINE_FIT, lineWeights, type LineFit } from './lineWeights'
import { ATOM_FRAGMENT, ATOM_VERTEX, atomVertex, COMPOSE_FRAGMENT, DOWNSAMPLE_FRAGMENT, FULLSCREEN_VERTEX, JUMP_FRAGMENT, MESH_FRAGMENT, MESH_VERTEX, SEED_FRAGMENT, SHADOW_FRAGMENT } from './shaders'

export interface ViewState {
  /** The stage's width and height the scale was set on, in CSS px, so another window can show the same picture. */
  stage?: [number, number]
  /** Rotation of the molecule as a quaternion x, y, z, w. */
  rotation: [number, number, number, number]
  /** Offset of the view centre from the molecule's centre, Å. */
  pan: [number, number]
  /** Screen pixels (CSS px) per ångström. */
  scale: number
}

export type Quality = 'draft' | 'final'

/** A picture: straight (not premultiplied) RGBA, top row first. */
export interface Picture {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface ImageOptions {
  width: number
  height: number
  /** Pixels per ångström. */
  scale: number
  transparent: boolean
  /** The view and look to draw; the screen's own are kept for after. */
  view?: ViewState
  recipe?: Recipe
  onProgress?: (done: number) => void
}

const INFO_WIDTH = 2048

/** Pixels the engine draws per CSS pixel: at least 2, so every line is supersampled as in the reference. */
export function internalPerCss(dpr: number) {
  return Math.max(2, dpr)
}

export class MoleculeRenderer {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private group = new THREE.Group()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private mesh: THREE.Mesh | null = null
  /** The representation's mesh (cartoon, surface, bonds), drawn into the same data as the atoms. */
  private repMesh: THREE.Mesh | null = null
  private meshMaterial = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: MESH_VERTEX, fragmentShader: MESH_FRAGMENT, side: THREE.DoubleSide })
  private atomMaterial: THREE.RawShaderMaterial
  /** The same, with the cutaway (see atomVertex). */
  private cutMaterial: THREE.RawShaderMaterial
  private shadowMaterial: THREE.RawShaderMaterial
  private composeMaterial: THREE.RawShaderMaterial
  private downMaterial: THREE.RawShaderMaterial
  private seedMaterial: THREE.RawShaderMaterial
  private jumpMaterial: THREE.RawShaderMaterial
  private jfa: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]
  private quad: THREE.Mesh
  private quadScene = new THREE.Scene()
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private dataRT: THREE.WebGLRenderTarget
  private shadeRT: THREE.WebGLRenderTarget
  private colorRT: THREE.WebGLRenderTarget
  private colorTex: THREE.DataTexture | null = null
  private infoTex: THREE.DataTexture | null = null
  private list: DrawList | null = null
  private recipe: Recipe | null = null
  private view: ViewState = { rotation: [0, 0, 0, 1], pan: [0, 0], scale: 10 }
  private css = { width: 1, height: 1, dpr: 1 }
  private zRange: [number, number] = [0, 1]
  private zRangeKey = ''
  /** Width of the thinnest part the draw list shows, Å (see featureOf). */
  private feature = 3
  /** How line weights follow the drawing's scale (see lineWeights); settable for wedges. */
  lineFit: LineFit = LINE_FIT

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
    const gl = this.renderer.getContext()
    if (!(gl instanceof WebGL2RenderingContext) || !this.renderer.extensions.has('EXT_color_buffer_float')) {
      throw new Error('This browser can’t draw to floating-point images, which the illustration needs (WebGL 2 with EXT_color_buffer_float).')
    }
    this.renderer.autoClear = false
    this.scene.add(this.group)
    this.atomMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: ATOM_VERTEX,
      fragmentShader: ATOM_FRAGMENT,
      uniforms: { uRadiusScale: { value: 1 } },
    })
    this.cutMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: atomVertex(true),
      fragmentShader: ATOM_FRAGMENT,
      // The radius scale is shared, so both materials follow it.
      uniforms: { uRadiusScale: this.atomMaterial.uniforms.uRadiusScale, uCutCenter: { value: new THREE.Vector3() } },
    })
    const tri = new THREE.BufferGeometry()
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const fs = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULLSCREEN_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    this.shadowMaterial = fs(SHADOW_FRAGMENT, {
      tData: { value: null },
      uStep: { value: 5 },
      uPxPerA: { value: 20 },
      uCone: { value: 2 },
      uRise: { value: 0.05 },
      uStrength: { value: 0.0023 },
      uFloor: { value: 0.5 },
      uStride: { value: 1 },
    })
    this.composeMaterial = fs(COMPOSE_FRAGMENT, {
      tData: { value: null },
      tShade: { value: null },
      tColor: { value: null },
      tInfo: { value: null },
      uInfoWidth: { value: INFO_WIDTH },
      uShadowOn: { value: true },
      uLineModel: { value: 1 },
      uStep: { value: 1 },
      uInk: { value: new THREE.Vector3(0, 0, 0) },
      uWhite: { value: false },
      uContourOn: { value: true },
      uContour: { value: new THREE.Vector4(3, 10, 0, 5) },
      uSubunitOn: { value: true },
      uSubunit: { value: new THREE.Vector2(3, 10) },
      uResidueOn: { value: false },
      uResidue: { value: new THREE.Vector3(3, 8, 6000) },
      uDraw: { value: new THREE.Vector2(0.5, 0.12) },
      tNearest: { value: null },
      uOutline: { value: 0 },
      uChain: { value: 0 },
      uInside: { value: 1 },
      uDetail: { value: 0 },
      uDeep: { value: 2.5 },
      uFogColor: { value: new THREE.Vector3(1, 1, 1) },
      uFog: { value: new THREE.Vector2(1, 1) },
      uZRange: { value: new THREE.Vector2(0, 1) },
      uBackground: { value: new THREE.Vector3(1, 1, 1) },
      uBackgroundAlpha: { value: 1 },
      uPass: { value: 0 },
    })
    this.seedMaterial = fs(SEED_FRAGMENT, { tData: { value: null } })
    this.jumpMaterial = fs(JUMP_FRAGMENT, { tSeed: { value: null }, uJump: { value: 1 } })
    this.downMaterial = fs(DOWNSAMPLE_FRAGMENT, { tSource: { value: null }, uFactor: { value: 2 }, uOffset: { value: new THREE.Vector2() } })
    this.quad = new THREE.Mesh(tri, this.shadowMaterial)
    this.quad.frustumCulled = false
    this.quadScene.add(this.quad)
    this.dataRT = makeTarget(2, 2, THREE.FloatType, THREE.RGBAFormat, true)
    this.shadeRT = makeTarget(2, 2, THREE.HalfFloatType, THREE.RedFormat, false)
    this.colorRT = makeTarget(2, 2, THREE.UnsignedByteType, THREE.RGBAFormat, false)
    this.jfa = [makeTarget(2, 2, THREE.FloatType, THREE.RGFormat, false), makeTarget(2, 2, THREE.FloatType, THREE.RGFormat, false)]
  }

  get maxTextureSize() {
    return this.renderer.capabilities.maxTextureSize
  }

  /**
   * While a picture is being made, tile by tile, changes from the screen wait here and are applied when it is done,
   * so every tile shows the same molecule, look and view. Pictures are made one at a time, in turn.
   */
  private busy = false
  private waiting: { list?: DrawList; colors?: Uint8Array; spot?: Uint8Array; recipe?: Recipe; view?: ViewState; size?: [number, number, number]; draw?: boolean } = {}
  private queue: Promise<unknown> = Promise.resolve()
  /** Called after a picture is done if the screen asked for a drawing meanwhile. */
  onIdle: (() => void) | null = null

  setDrawList(list: DrawList) {
    if (this.busy) {
      this.waiting.list = list
      this.waiting.colors = undefined
      return
    }
    this.list = list
    if (this.mesh) {
      this.group.remove(this.mesh)
      this.mesh.geometry.dispose()
    }
    this.colorTex?.dispose()
    this.infoTex?.dispose()
    if (this.repMesh) {
      this.group.remove(this.repMesh)
      this.repMesh.geometry.dispose()
      this.repMesh = null
    }
    const n = list.count
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    // A representation may draw only some spheres, at its own sizes; each keeps its draw-list number.
    const only = list.rep?.spheres
    const m = only ? only.index.length : n
    const center = only ? new Float32Array(m * 3) : list.position
    const index = new Float32Array(m)
    for (let i = 0; i < m; i++) {
      const j = only ? only.index[i] : i
      index[i] = j + 1
      if (only) center.set(list.position.subarray(j * 3, j * 3 + 3), i * 3)
    }
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(center, 3))
    g.setAttribute('aRadius', new THREE.InstancedBufferAttribute(only ? only.radius : list.radius, 1))
    g.setAttribute('aIndex', new THREE.InstancedBufferAttribute(index, 1))
    g.instanceCount = m
    if (list.cut && list.cutCenter) {
      let cut = list.cut
      if (only) {
        cut = new Float32Array(m * 4)
        for (let i = 0; i < m; i++) cut.set(list.cut.subarray(only.index[i] * 4, only.index[i] * 4 + 4), i * 4)
      }
      g.setAttribute('aCut', new THREE.InstancedBufferAttribute(cut, 4))
      ;(this.cutMaterial.uniforms.uCutCenter.value as THREE.Vector3).set(...list.cutCenter)
    }
    this.mesh = new THREE.Mesh(g, list.cut && list.cutCenter ? this.cutMaterial : this.atomMaterial)
    this.mesh.frustumCulled = false
    this.group.add(this.mesh)
    const rm = list.rep?.mesh
    if (rm && rm.index.length) {
      const mg = new THREE.BufferGeometry()
      mg.setAttribute('position', new THREE.BufferAttribute(rm.position, 3))
      mg.setAttribute('normal', new THREE.BufferAttribute(rm.normal, 3))
      mg.setAttribute('aGroup', new THREE.BufferAttribute(rm.group, 1))
      mg.setIndex(new THREE.BufferAttribute(rm.index, 1))
      this.repMesh = new THREE.Mesh(mg, this.meshMaterial)
      this.repMesh.frustumCulled = false
      this.group.add(this.repMesh)
    }

    const rows = Math.max(1, Math.ceil(n / INFO_WIDTH))
    const colors = new Uint8Array(INFO_WIDTH * rows * 4)
    colors.set(list.color)
    this.colorTex = new THREE.DataTexture(colors, INFO_WIDTH, rows, THREE.RGBAFormat, THREE.UnsignedByteType)
    this.colorTex.needsUpdate = true
    const info = new Float32Array(INFO_WIDTH * rows * 4)
    for (let i = 0; i < n; i++) {
      info[i * 4] = list.subunit[i]
      info[i * 4 + 1] = list.residue[i]
      info[i * 4 + 2] = list.spot?.[i] ?? 0
    }
    this.infoTex = new THREE.DataTexture(info, INFO_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType)
    this.infoTex.needsUpdate = true
    this.zRangeKey = ''
    this.feature = featureOf(list)
  }

  /** Recolours without rebuilding the spheres (same atoms, same order); `spot` marks the highlighted ones. */
  setColors(color: Uint8Array, spot?: Uint8Array) {
    if (this.busy) {
      this.waiting.colors = color
      this.waiting.spot = spot
      return
    }
    if (!this.colorTex || !this.infoTex || !this.list) return
    ;(this.colorTex.image.data as Uint8Array).set(color)
    this.colorTex.needsUpdate = true
    const info = this.infoTex.image.data as Float32Array
    for (let i = 0; i < this.list.count; i++) info[i * 4 + 2] = spot?.[i] ?? 0
    this.infoTex.needsUpdate = true
  }

  /**
   * Draws the same spheres at other places, x, y, z of each, or at their own again with null. For a drawing of every
   * atom (no representation); a new draw list starts at its own places. While a picture is being made it is left out.
   */
  setPlaces(places: Float32Array | null) {
    if (this.busy || !this.list || this.list.rep || !this.mesh) return
    const g = this.mesh.geometry
    let at = g.getAttribute('aCenter') as THREE.InstancedBufferAttribute
    if (at.array === this.list.position) {
      if (!places) return
      // The list's own places are kept.
      at = new THREE.InstancedBufferAttribute(new Float32Array(places.length), 3)
      at.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('aCenter', at)
    }
    ;(at.array as Float32Array).set(places ?? this.list.position)
    at.needsUpdate = true
  }

  setRecipe(r: Recipe) {
    if (this.busy) this.waiting.recipe = r
    else this.recipe = r
  }

  setView(v: ViewState) {
    const copy: ViewState = { rotation: [...v.rotation], pan: [...v.pan], scale: v.scale }
    if (this.busy) this.waiting.view = copy
    else this.view = copy
  }

  getView(): ViewState {
    return { rotation: [...this.view.rotation], pan: [...this.view.pan], scale: this.view.scale }
  }

  /** Size of the canvas in CSS pixels and the screen's device pixel ratio. */
  resize(width: number, height: number, dpr: number) {
    if (this.busy) {
      this.waiting.size = [width, height, dpr]
      return
    }
    this.css = { width: Math.max(1, width), height: Math.max(1, height), dpr }
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.css.width, this.css.height, false)
  }

  /** The atom (sphere index) under a point in CSS pixels, or -1 for the background. */
  pick(x: number, y: number): number {
    if (this.busy) return -1
    const k = internalPerCss(this.css.dpr)
    const w = this.dataRT.width
    const h = this.dataRT.height
    const px = Math.floor(x * k)
    const py = h - 1 - Math.floor(y * k)
    if (px < 0 || py < 0 || px >= w || py >= h) return -1
    const out = new Float32Array(4)
    this.renderer.readRenderTargetPixels(this.dataRT, px, py, 1, 1, out)
    return Math.round(out[1]) - 1
  }

  /** Draws the view on the canvas. 'draft' takes a quarter of the shadow samples, for turning and dragging. */
  render(quality: Quality = 'final') {
    if (this.busy) {
      this.waiting.draw = true
      return
    }
    if (!this.list || !this.recipe) {
      this.renderer.setRenderTarget(null)
      this.renderer.setClearColor(0xffffff, 0)
      this.renderer.clear()
      return
    }
    // The screen always shows the whole picture, even if an export of layers stopped part way.
    this.composeMaterial.uniforms.uPass.value = 0
    const k = internalPerCss(this.css.dpr)
    const iw = Math.round(this.css.width * k)
    const ih = Math.round(this.css.height * k)
    const halfW = this.css.width / 2 / this.view.scale
    const halfH = this.css.height / 2 / this.view.scale
    const [px, py] = this.view.pan
    this.drawPasses(iw, ih, { left: px - halfW, right: px + halfW, top: py + halfH, bottom: py - halfH }, this.view.scale * k, k / 2, quality, 1)
    // Down to the canvas.
    const dw = Math.round(this.css.width * this.css.dpr)
    this.downMaterial.uniforms.tSource.value = this.colorRT.texture
    this.downMaterial.uniforms.uFactor.value = iw / dw
    ;(this.downMaterial.uniforms.uOffset.value as THREE.Vector2).set(0, 0)
    this.quad.material = this.downMaterial
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0xffffff, 0)
    this.renderer.clear()
    this.renderer.render(this.quadScene, this.quadCamera)
  }

  /**
   * Renders an image of `width` x `height` pixels at `scale` pixels per ångström, centred like the view, in tiles,
   * supersampled 2x as the reference was. Returns straight (not premultiplied) RGBA, top row first.
   */
  async renderImage(opts: ImageOptions) {
    return (await this.renderLayers({ ...opts, passes: [0] }))[0]
  }

  /**
   * The same, as several pictures from one set of passes: 0 the picture; 1 flat colour, 2 shadow, 3 depth fade and
   * 4 lines, which stack back into the picture with normal blending, for designers who want to work on each.
   */
  renderLayers(opts: ImageOptions & { passes: number[] }): Promise<Picture[]> {
    const job = this.queue.then(() => this.makeLayers(opts))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async makeLayers(opts: ImageOptions & { passes: number[] }): Promise<Picture[]> {
    if (!this.list || !this.recipe) throw new Error('Nothing to draw yet. Open a molecule first.')
    const screen = { view: this.view, recipe: this.recipe }
    if (opts.view) this.view = { rotation: [...opts.view.rotation], pan: [...opts.view.pan], scale: opts.view.scale }
    if (opts.recipe) this.recipe = opts.recipe
    this.busy = true
    try {
      return await this.tiles(opts)
    } finally {
      this.view = screen.view
      this.recipe = screen.recipe
      this.busy = false
      this.composeMaterial.uniforms.uPass.value = 0
      this.renderer.setRenderTarget(null)
      const w = this.waiting
      this.waiting = {}
      if (w.list) this.setDrawList(w.list)
      if (w.colors) this.setColors(w.colors, w.spot)
      if (w.recipe) this.setRecipe(w.recipe)
      if (w.view) this.setView(w.view)
      if (w.size) this.resize(...w.size)
      if (w.draw || w.list || w.colors || w.recipe || w.view || w.size) this.onIdle?.()
    }
  }

  private async tiles(opts: ImageOptions & { passes: number[] }): Promise<Picture[]> {
    const { width, height, scale } = opts
    const ss = 2
    const pxPerA = scale * ss
    const r = this.recipe!
    const kernel = 3 * Math.max(1, r.lineWeight) * (1 + Math.max(r.drawing.outline, r.drawing.chains))
    const margin = 2 * Math.ceil((r.shadow.on ? r.shadow.reach * pxPerA : 0) / 2 + kernel + 2)
    const maxT = Math.min(this.maxTextureSize, 4096)
    if (2 * margin > maxT - 256) {
      throw new Error('At this size the shadows reach too far past each tile for the graphics card. Make the export smaller, or shorten the shadows’ reach in Look.')
    }
    const tile = Math.max(256, Math.floor((maxT - 2 * margin) / ss) * ss)
    const outs = opts.passes.map(() => new Uint8ClampedArray(width * height * 4))
    const fullW = width * ss
    const fullH = height * ss
    const halfW = width / 2 / scale
    const halfH = height / 2 / scale
    const [cx, cy] = this.view.pan
    const left = cx - halfW
    const top = cy + halfH
    const downRT = makeTarget(2, 2, THREE.UnsignedByteType, THREE.RGBAFormat, false)
    try {
    const tiles: [number, number][] = []
    for (let ty = 0; ty < fullH; ty += tile) for (let tx = 0; tx < fullW; tx += tile) tiles.push([tx, ty])
    let done = 0
    for (const [tx, ty] of tiles) {
      const tw = Math.min(tile, fullW - tx)
      const th = Math.min(tile, fullH - ty)
      const x0 = tx - margin
      const y0 = ty - margin
      const iw = tw + 2 * margin
      const ih = th + 2 * margin
      const frustum = {
        left: left + x0 / pxPerA,
        right: left + (x0 + iw) / pxPerA,
        top: top - y0 / pxPerA,
        bottom: top - (y0 + ih) / pxPerA,
      }
      const ow = tw / ss
      const oh = th / ss
      const pixels = new Uint8Array(ow * oh * 4)
      const ox = tx / ss
      const oy = ty / ss
      for (let k = 0; k < opts.passes.length; k++) {
        const u = this.composeMaterial.uniforms
        u.uPass.value = opts.passes[k]
        if (k === 0) this.drawPasses(iw, ih, frustum, pxPerA, 1, 'final', opts.transparent || opts.passes[0] > 0 ? 0 : 1)
        else {
          // The same depth, shadow and outline; only the colour pass again.
          u.uBackgroundAlpha.value = opts.transparent || opts.passes[k] > 0 ? 0 : 1
          this.quad.material = this.composeMaterial
          this.renderer.setRenderTarget(this.colorRT)
          this.renderer.render(this.quadScene, this.quadCamera)
        }
        // Down 2x, skipping the margin.
        downRT.setSize(ow, oh)
        this.downMaterial.uniforms.tSource.value = this.colorRT.texture
        this.downMaterial.uniforms.uFactor.value = ss
        ;(this.downMaterial.uniforms.uOffset.value as THREE.Vector2).set(margin, margin)
        this.quad.material = this.downMaterial
        this.renderer.setRenderTarget(downRT)
        this.renderer.render(this.quadScene, this.quadCamera)
        this.renderer.readRenderTargetPixels(downRT, 0, 0, ow, oh, pixels)
        // Flip rows into the image and undo the premultiplied alpha.
        const out = outs[k]
        for (let row = 0; row < oh; row++) {
          const src = (oh - 1 - row) * ow * 4
          const dst = ((oy + row) * width + ox) * 4
          for (let i = 0; i < ow * 4; i += 4) {
            const a = pixels[src + i + 3]
            const f = a ? 255 / a : 0
            out[dst + i] = Math.min(255, Math.round(pixels[src + i] * f))
            out[dst + i + 1] = Math.min(255, Math.round(pixels[src + i + 1] * f))
            out[dst + i + 2] = Math.min(255, Math.round(pixels[src + i + 2] * f))
            out[dst + i + 3] = a
          }
        }
      }
      this.composeMaterial.uniforms.uPass.value = 0
      done++
      opts.onProgress?.(done / tiles.length)
      // Let the page breathe between tiles.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return outs.map((data) => ({ width, height, data }))
    } finally {
      downRT.dispose()
    }
  }

  /** The front and back of the molecule along the view, from the atoms, for fog. */
  private updateZRange() {
    const list = this.list!
    const q = new THREE.Quaternion(...this.view.rotation)
    const key = q.toArray().join(',') + list.count
    if (key === this.zRangeKey) return
    this.zRangeKey = key
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q).elements
    let zmax = -Infinity
    let zmin = Infinity
    for (let i = 0; i < list.count; i++) {
      const z = m[2] * list.position[i * 3] + m[6] * list.position[i * 3 + 1] + m[10] * list.position[i * 3 + 2]
      if (z + list.radius[i] > zmax) zmax = z + list.radius[i]
      if (z < zmin) zmin = z
    }
    if (!Number.isFinite(zmax)) {
      zmax = 0
      zmin = 0
    }
    this.zRange = [zmax, zmax - zmin]
  }

  private drawPasses(
    iw: number,
    ih: number,
    frustum: { left: number; right: number; top: number; bottom: number },
    pxPerA: number,
    lineStep: number,
    quality: Quality,
    backgroundAlpha: number,
  ) {
    const list = this.list!
    const r = this.recipe!
    for (const t of [this.dataRT, this.shadeRT, this.colorRT, ...this.jfa]) if (t.width !== iw || t.height !== ih) t.setSize(iw, ih)

    // Camera: the molecule turns about its centre; the camera stands in front of it, looking down -z.
    const extent = Math.max(list.extent, 1)
    this.group.quaternion.set(...this.view.rotation)
    this.group.updateMatrixWorld(true)
    const cam = this.camera
    cam.left = frustum.left
    cam.right = frustum.right
    cam.top = frustum.top
    cam.bottom = frustum.bottom
    cam.near = 1
    cam.far = 2 * extent + 20
    cam.position.set(0, 0, extent + 10)
    cam.lookAt(0, 0, 0)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld(true)

    const gl = this.renderer
    // 1. Atoms.
    gl.setRenderTarget(this.dataRT)
    gl.setClearColor(0x000000, 0)
    gl.clear(true, true, false)
    gl.render(this.scene, cam)

    // 2. Shadows.
    if (r.shadow.on) {
      const u = this.shadowMaterial.uniforms
      u.tData.value = this.dataRT.texture
      u.uStep.value = (r.shadow.reach * pxPerA) / 10
      u.uPxPerA.value = pxPerA
      u.uCone.value = r.shadow.cone
      u.uRise.value = r.shadow.minRise
      u.uStrength.value = r.shadow.strength
      u.uFloor.value = r.shadow.floor
      u.uStride.value = quality === 'draft' ? 2 : 1
      this.quad.material = this.shadowMaterial
      gl.setRenderTarget(this.shadeRT)
      gl.render(this.quadScene, this.quadCamera)
    }

    // Line weights, in pixels of this image. The inside lines straddle each edge, half on each side.
    const w = lineWeights(r, lineStep, this.feature * pxPerA, r.lineFit === false ? { ...this.lineFit, mode: 'fixed' } : this.lineFit)
    const { step, outline, chain } = w

    // The outside outline needs each background pixel's distance to the molecule: a jump flood.
    let nearest = this.jfa[0]
    if (outline > 0) {
      this.seedMaterial.uniforms.tData.value = this.dataRT.texture
      this.quad.material = this.seedMaterial
      gl.setRenderTarget(this.jfa[0])
      gl.render(this.quadScene, this.quadCamera)
      let jump = 1
      while (jump < outline + 2) jump *= 2
      const jumps: number[] = []
      for (let k = jump; k >= 1; k = Math.floor(k / 2)) jumps.push(k)
      jumps.push(1)
      let from = 0
      this.quad.material = this.jumpMaterial
      for (const k of jumps) {
        this.jumpMaterial.uniforms.tSeed.value = this.jfa[from].texture
        this.jumpMaterial.uniforms.uJump.value = k
        gl.setRenderTarget(this.jfa[1 - from])
        gl.render(this.quadScene, this.quadCamera)
        from = 1 - from
      }
      nearest = this.jfa[from]
    }

    // 3. Colour and ink.
    this.updateZRange()
    const zMaxView = this.zRange[0] - (extent + 10)
    const u = this.composeMaterial.uniforms
    u.tData.value = this.dataRT.texture
    u.tShade.value = this.shadeRT.texture
    u.tColor.value = this.colorTex
    u.tInfo.value = this.infoTex
    u.uShadowOn.value = r.shadow.on
    u.uLineModel.value = r.lines === 'illustrate' ? 0 : 1
    u.uStep.value = step
    ;(u.uInk.value as THREE.Vector3).set(...hexToRgb(r.ink))
    u.uWhite.value = r.fill === 'white'
    u.uContourOn.value = r.contour.on
    ;(u.uContour.value as THREE.Vector4).set(r.contour.low, r.contour.high, r.contour.depthMin, Math.max(r.contour.depthMax, r.contour.depthMin + 1e-3))
    u.uSubunitOn.value = r.subunit.on
    ;(u.uSubunit.value as THREE.Vector2).set(r.subunit.low, Math.max(r.subunit.high, r.subunit.low + 1e-3))
    u.uResidueOn.value = r.residue.on
    ;(u.uResidue.value as THREE.Vector3).set(r.residue.low, Math.max(r.residue.high, r.residue.low + 1e-3), r.residue.gap)
    ;(u.uDraw.value as THREE.Vector2).set(r.drawing.depth, r.drawing.fold)
    u.tNearest.value = nearest.texture
    u.uOutline.value = outline
    u.uChain.value = chain
    u.uInside.value = w.inside
    u.uDetail.value = detailLevel(r.drawing.detail)
    u.uDeep.value = r.drawing.deep
    ;(u.uFogColor.value as THREE.Vector3).set(...hexToRgb(r.fog.color))
    ;(u.uFog.value as THREE.Vector2).set(r.fog.front, r.fog.back)
    ;(u.uZRange.value as THREE.Vector2).set(zMaxView, this.zRange[1])
    ;(u.uBackground.value as THREE.Vector3).set(...hexToRgb(r.background))
    u.uBackgroundAlpha.value = backgroundAlpha
    this.quad.material = this.composeMaterial
    gl.setRenderTarget(this.colorRT)
    gl.render(this.quadScene, this.quadCamera)
  }

  dispose() {
    this.dataRT.dispose()
    this.shadeRT.dispose()
    this.colorRT.dispose()
    for (const t of this.jfa) t.dispose()
    this.colorTex?.dispose()
    this.infoTex?.dispose()
    this.mesh?.geometry.dispose()
    this.repMesh?.geometry.dispose()
    this.meshMaterial.dispose()
    this.renderer.dispose()
  }
}

/** Level of detail of the drawing lines for the shader: 0 atoms, 1 residues, 2 chains. */
export function detailLevel(detail: Recipe['drawing']['detail']): number {
  return detail === 'atoms' ? 0 : detail === 'residues' ? 1 : 2
}

function makeTarget(w: number, h: number, type: THREE.TextureDataType, format: THREE.PixelFormat, depth: boolean) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type,
    format,
    depthBuffer: depth,
    stencilBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
  })
  t.texture.colorSpace = THREE.NoColorSpace
  return t
}
