import assert from 'node:assert/strict'
const kept = new Map(); globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }
const { firstEngine, chooseEngine, engineFailed } = await import('./voiceEngine.ts')
const CH = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36', MAC = 'Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/17 Safari/605', MACCH = 'Mozilla/5.0 (Macintosh) Chrome/130 Safari/537', IP = 'Mozilla/5.0 (iPhone) AppleWebKit Safari/604'
assert.deepEqual([CH, MAC, MACCH, IP].map((u) => firstEngine(u)), ['browser', 'server', 'browser', 'server'])
engineFailed(1e12); assert.equal(firstEngine(CH, 1e12 + 3600_000), 'server'); assert.equal(firstEngine(CH, 1e12 + 7 * 3600_000), 'browser')
chooseEngine('server'); assert.equal(firstEngine(CH), 'server'); chooseEngine('browser'); assert.equal(firstEngine(IP), 'browser'); engineFailed(); assert.equal(firstEngine(CH), 'server')
console.log('voice engine ok')
