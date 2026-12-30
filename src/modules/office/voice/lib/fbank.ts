/**
 * The picture of speech that the speaker model reads: 80 mel bands (natural logarithm) every 10 ms of 16 kHz sound, made the way
 * Kaldi makes it (window 25 ms «povey», pre-emphasis 0.97, 512-point transform). Pure arithmetic; runs in a worker and in the tests.
 */
export const RATE = 16000, BANDS = 80
const SIZE = 400, HOP = 160, N = 512, BINS = N / 2
const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N))
const flip = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r })
const povey = Float64Array.from({ length: SIZE }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1))) ** 0.85)
const re = new Float64Array(N), im = new Float64Array(N)
function fft(x: Float64Array) {
  for (let i = 0; i < N; i++) { re[i] = x[flip[i]]; im[i] = 0 }
  for (let half = 1; half < N; half *= 2) { const jump = N / (2 * half); for (let s = 0; s < N; s += 2 * half) for (let k = 0; k < half; k++) { const c = cos[k * jump], d = sin[k * jump], a = s + k, b = a + half, r = re[b] * c - im[b] * d, m = re[b] * d + im[b] * c; re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m } }
}
const toMel = (f: number) => 1127 * Math.log(1 + f / 700)
const bank = (() => {
  const lo = toMel(20), step = (toMel(RATE / 2) - lo) / (BANDS + 1)
  return Array.from({ length: BANDS }, (_, b) => {
    const l = lo + b * step, c = l + step, r = c + step, w: number[] = []; let from = -1
    for (let k = 0; k < BINS; k++) { const m = toMel((k * RATE) / N); if (m > l && m < r) { if (from < 0) from = k; w.push(m <= c ? (m - l) / (c - l) : (r - m) / (r - c)) } }
    return { from: Math.max(0, from), w: Float64Array.from(w) }
  })
})()
/** frames × 80, one row every 10 ms; row t covers the 25 ms from t · 10 ms */
export function fbank(samples: Float32Array): Float32Array {
  const frames = Math.max(0, Math.floor((samples.length - SIZE) / HOP) + 1), out = new Float32Array(frames * BANDS), x = new Float64Array(N)
  for (let t = 0; t < frames; t++) {
    const s = t * HOP; let mean = 0
    for (let i = 0; i < SIZE; i++) mean += samples[s + i]
    mean /= SIZE
    for (let i = SIZE - 1; i >= 0; i--) { const v = samples[s + i] - mean, p = samples[s + Math.max(0, i - 1)] - mean; x[i] = (v - 0.97 * p) * 32768 * povey[i] }
    x.fill(0, SIZE); fft(x)
    for (let b = 0; b < BANDS; b++) { const { from, w } = bank[b]; let v = 0; for (let k = 0; k < w.length; k++) { const f = from + k; v += w[k] * (re[f] * re[f] + im[f] * im[f]) } out[t * BANDS + b] = Math.log(Math.max(v, 1.1920929e-7)) }
  }
  return out
}
