// Hills and chance that come out the same every time: the same project gives the same picture (as in scripts/spread-scene/machines.js).
let seed = 11; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647
const G = Array.from({ length: 256 }, () => { const a = R() * 6.2832; return [Math.cos(a), Math.sin(a)] }), P = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, d = (a, b) => { const g = G[P[(P[(i + a) & 255] + j + b) & 255]]; return g[0] * (u - a) + g[1] * (v - b) }, p = fade(u), q = fade(v); return ((d(0, 0) * (1 - p) + d(1, 0) * p) * (1 - q) + (d(0, 1) * (1 - p) + d(1, 1) * p) * q) * 1.5 }
// every octave is turned, so no straight edges of the noise grid show in the hills
const turn = (x, y) => [x * 1.62 - y * 1.21 + 5.3, x * 1.21 + y * 1.62 + 1.7]
const fbm = (x, y, o) => { let s = 0, a = 1; while (o--) { s += noise(x, y) * a; a *= .47; [x, y] = turn(x, y) } return s }
export { R, noise, fbm, sm }
