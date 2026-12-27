// Face check — the arithmetic shared by the phone (which guides the person) and the server (which decides). No DOM, no Deno.
// Finding the face: YuNet. Telling who it is: SFace, 128 numbers per face, compared by the cosine of their angle.

export interface Img { data: Uint8Array | Uint8ClampedArray; width: number; height: number } // RGBA
export interface Face { score: number; x: number; y: number; w: number; h: number; /** right eye, left eye, nose, right and left corner of the mouth (the person's own right) */ pts: number[][] }
export type Move = 'right' | 'left' | 'near'
export const MOVES: Move[] = ['right', 'left', 'near']
// deno-lint-ignore no-explicit-any
type Ort = any
type Out = Record<string, { data: Float32Array; dims: readonly number[] }>

/** how alike two faces must be. Same people seldom fall under 0.45, different ones seldom pass 0.36 */
export const SAME = 0.45, UNSURE = 0.36
export const verdict = (score: number): 'match' | 'unsure' | 'mismatch' => score >= SAME ? 'match' : score >= UNSURE ? 'unsure' : 'mismatch'

/** the picture scaled into a square of `side`, as the finder wants it: planes of blue, green, red, 0–255 */
export function planes(img: Img, side: number): { data: Float32Array; k: number } {
  const k = side / Math.max(img.width, img.height), w = Math.min(side, Math.round(img.width * k)), h = Math.min(side, Math.round(img.height * k)), n = side * side
  const out = new Float32Array(3 * n), d = img.data
  for (let y = 0; y < h; y++) {
    const fy = Math.min(img.height - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = Math.floor(fy), y1 = Math.min(img.height - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(img.width - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = Math.floor(fx), x1 = Math.min(img.width - 1, x0 + 1), wx = fx - x0
      const a = (y0 * img.width + x0) * 4, b = (y0 * img.width + x1) * 4, c = (y1 * img.width + x0) * 4, e = (y1 * img.width + x1) * 4, o = y * side + x
      for (let ch = 0; ch < 3; ch++) out[(2 - ch) * n + o] = (d[a + ch] * (1 - wx) + d[b + ch] * wx) * (1 - wy) + (d[c + ch] * (1 - wx) + d[e + ch] * wx) * wy
    }
  }
  return { data: out, k }
}

/** every face the finder saw, largest first, in the picture's own pixels */
export function decodeFaces(o: Out, side: number, k: number, min = 0.7): Face[] {
  const found: Face[] = []
  for (const s of [8, 16, 32]) {
    const cols = side / s, cls = o[`cls_${s}`].data, obj = o[`obj_${s}`].data, box = o[`bbox_${s}`].data, kps = o[`kps_${s}`].data
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.max(0, Math.min(1, cls[i])) * Math.max(0, Math.min(1, obj[i])))
      if (score < min) continue
      const c = i % cols, r = Math.floor(i / cols), w = Math.exp(box[i * 4 + 2]) * s, h = Math.exp(box[i * 4 + 3]) * s
      const cx = (c + box[i * 4]) * s, cy = (r + box[i * 4 + 1]) * s
      found.push({ score, x: (cx - w / 2) / k, y: (cy - h / 2) / k, w: w / k, h: h / k, pts: [0, 1, 2, 3, 4].map((j) => [(kps[i * 10 + j * 2] + c) * s / k, (kps[i * 10 + j * 2 + 1] + r) * s / k]) })
    }
  }
  found.sort((a, b) => b.score - a.score)
  const keep: Face[] = []
  for (const f of found) if (!keep.some((g) => { const iw = Math.min(f.x + f.w, g.x + g.w) - Math.max(f.x, g.x), ih = Math.min(f.y + f.h, g.y + g.h) - Math.max(f.y, g.y), i = Math.max(0, iw) * Math.max(0, ih); return i / (f.w * f.h + g.w * g.h - i) > 0.3 })) keep.push(f)
  return keep.sort((a, b) => b.w * b.h - a.w * a.h)
}

/** where the head points: yaw < 0 = turned to the person's own right; pitch falls when the head goes up */
export function pose(f: Face): { yaw: number; pitch: number } {
  const [re, le, n, rm, lm] = f.pts, ex = le[0] - re[0], ey = le[1] - re[1], eye = Math.hypot(ex, ey) || 1, ux = ex / eye, uy = ey / eye
  // measured along and across the line of the eyes, so a tilted phone does not matter
  const along = (p: number[]) => (p[0] - (re[0] + le[0]) / 2) * ux + (p[1] - (re[1] + le[1]) / 2) * uy
  const down = (p: number[]) => -(p[0] - (re[0] + le[0]) / 2) * uy + (p[1] - (re[1] + le[1]) / 2) * ux
  const mouth = (down(rm) + down(lm)) / 2 || 1
  return { yaw: along(n) / Math.max(eye, mouth * 0.9), pitch: down(n) / mouth }
}
export const isFront = (f: Face) => { const p = pose(f); return Math.abs(p.yaw) < 0.14 && p.pitch > 0.3 && p.pitch < 0.8 }
/** was the asked movement made, seen from the same person looking straight? The phone asks for a little more than the
 *  server needs (`slack`), so what the phone took as done is not refused for the noise of a picture */
export function moved(front: Face, f: Face, m: Move, slack = 0): boolean {
  const turn = pose(f).yaw - pose(front).yaw
  return m === 'near' ? f.w / front.w > 1.28 - slack * 2 : (m === 'right' ? -turn : turn) > 0.15 - slack
}

const REF = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]]
/** the face turned upright and cut to 112 × 112, planes of red, green, blue */
export function aligned(img: Img, f: Face): Float32Array {
  let sx = 0, sy = 0, dx = 0, dy = 0
  for (let i = 0; i < 5; i++) { sx += f.pts[i][0] / 5; sy += f.pts[i][1] / 5; dx += REF[i][0] / 5; dy += REF[i][1] / 5 }
  let a = 0, b = 0, v = 0
  for (let i = 0; i < 5; i++) { const x = f.pts[i][0] - sx, y = f.pts[i][1] - sy, u = REF[i][0] - dx, w = REF[i][1] - dy; a += x * u + y * w; b += x * w - y * u; v += x * x + y * y }
  a /= v || 1; b /= v || 1
  const det = a * a + b * b || 1, n = 112 * 112, out = new Float32Array(3 * n), d = img.data
  for (let y = 0; y < 112; y++) for (let x = 0; x < 112; x++) {
    const u = x - dx, w = y - dy, fx = (a * u + b * w) / det + sx, fy = (-b * u + a * w) / det + sy, x0 = Math.floor(fx), y0 = Math.floor(fy)
    if (x0 < 0 || y0 < 0 || x0 + 1 >= img.width || y0 + 1 >= img.height) continue
    const wx = fx - x0, wy = fy - y0, p = (y0 * img.width + x0) * 4, q = p + img.width * 4
    for (let ch = 0; ch < 3; ch++) out[ch * n + y * 112 + x] = (d[p + ch] * (1 - wx) + d[p + 4 + ch] * wx) * (1 - wy) + (d[q + ch] * (1 - wx) + d[q + 4 + ch] * wx) * wy
  }
  return out
}
export const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i] } return s / (Math.sqrt(x * y) || 1) }

/** light on the face, 0–255: too dark or washed out is said before the picture is taken */
export function brightness(img: Img, f: Face): number {
  let s = 0, n = 0
  for (let y = Math.max(0, Math.round(f.y)); y < Math.min(img.height, f.y + f.h); y += 4) for (let x = Math.max(0, Math.round(f.x)); x < Math.min(img.width, f.x + f.w); x += 4) { const p = (y * img.width + x) * 4; s += img.data[p] * 0.3 + img.data[p + 1] * 0.59 + img.data[p + 2] * 0.11; n++ }
  return n ? s / n : 0
}

export async function openSession(ort: Ort, wasm: ArrayBuffer | null, model: Uint8Array): Promise<Ort> {
  if (wasm) ort.env.wasm.wasmBinary = wasm
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.logLevel = 'error'
  return await ort.InferenceSession.create(model, { executionProviders: ['wasm'], logSeverityLevel: 3 })
}
export async function findFaces(ort: Ort, finder: Ort, img: Img, side = 320): Promise<Face[]> {
  const p = planes(img, side)
  return decodeFaces(await finder.run({ [finder.inputNames[0]]: new ort.Tensor('float32', p.data, [1, 3, side, side]) }), side, p.k)
}
export async function describe(ort: Ort, matcher: Ort, img: Img, f: Face): Promise<number[]> {
  const r = await matcher.run({ [matcher.inputNames[0]]: new ort.Tensor('float32', aligned(img, f), [1, 3, 112, 112]) })
  return Array.from(r[matcher.outputNames[0]].data as Float32Array)
}
