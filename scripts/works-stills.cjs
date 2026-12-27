// The sample pictures of the control modules (WorksFrame): shown blurred while the project's own picture is being drawn, and as they are where a browser cannot draw.
// npm run dev -- --port 4302, then: node scripts/works-stills.cjs [kind,…]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), out = path.join(__dirname, '../src/components/common/works/art')
const hills = Array.from({ length: 60 }, (_, i) => [i * 2, 900 + 340 * Math.sin(i * .23) + 160 * Math.sin(i * .61 + 1)])
const DATA = {
  pressure: { profile: hills, sections: Array.from({ length: 9 }, (_, i) => ({ code: `${i}`, from: i * 13.1, to: (i + 1) * 13.1, stage: 'planned', failed: false, head: i * 13.1 })) },
  station: { kind: 'valve', paint: 1, share: Object.fromEntries(['civil', 'structure', 'mechanical', 'piping', 'welding', 'ndt', 'electrical', 'instrument', 'testing'].map((k) => [k, 0])) },
  gas: { systems: ['1', '2', '3'].map((code) => ({ code, stage: 1 })) },
  weather: { areas: ['design', 'supply', 'land', 'build', 'money', 'start'].map((kind, i) => ({ kind, count: 2 + (i % 3), score: 8, critical: 0, late: 0, chance: 0, done: 0 })) },
  bridges: { people: Array.from({ length: 12 }, (_, i) => ({ key: `${i}`, power: 3 + (i % 3), level: 1 + (i % 4), want: 3, attitude: 'neutral', fresh: false, concerns: 0 })) },
  rockfall: { cleared: 0, steps: Array.from({ length: 7 }, (_, i) => ({ key: `${i}`, machine: null, rocks: [{ size: 'high', late: 0 }, { size: 'medium', late: 0 }] })) },
  gates: { gates: ['weld', 'coating', 'linecoat', 'pretest', 'ncr', 'capa', 'forms'].map((key) => ({ key, ok: 0, bad: 0, late: 0 })) },
  blueprint: { stream: 'detail', areas: ['pipeline', 'piping', 'process', 'civil', 'electrical', 'instrument', 'cp', 'general'].map((key) => ({ key, share: .5, pile: 0 })) },
  sketch: { stream: 'basic', areas: ['pipeline', 'piping', 'process', 'civil', 'electrical', 'instrument', 'cp', 'general'].map((key) => ({ key, share: .3, pile: 0 })) },
  pulse: { index: 60, history: [60, 60, 60, 60, 60], domains: ['schedule', 'finance', 'execution', 'quality', 'supply', 'risk'].map((key) => ({ key, score: 60 })) },
  railway: { now: 0, plan: 0, base: .97, end: .97, sidings: [], stops: [.2, .45, .75].map((t, i) => ({ key: `${i}`, t, done: false, late: false })) },
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage()
  await p.goto(process.env.BASE ?? 'http://127.0.0.1:4302/', { waitUntil: 'domcontentloaded' })
  const kinds = (process.argv[2] ?? Object.keys(DATA).join(',')).split(',')
  await Promise.all(kinds.flatMap((kind) => ['night', 'day'].map(async (mode) => {
    const r = await p.evaluate(([kind, mode, data]) => new Promise((ok) => { const w = new Worker('/src/components/common/works/scene.worker.js', { type: 'module' }); w.onerror = (e) => ok({ error: e.message }); w.onmessage = async ({ data: r }) => { if (r.error) return ok(r); const m = await createImageBitmap(r.blob), c = new OffscreenCanvas(1440, 600); c.getContext('2d').drawImage(m, 0, 0, 1440, 600); const a = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: .62 })).arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); ok({ data: btoa(s) }) }; w.postMessage({ kind, mode, data, W: 2880, H: 1200 }) }), [kind, mode, DATA[kind]])
    if (r.error) return console.log(kind, mode, 'FAIL', r.error)
    fs.writeFileSync(path.join(out, `${kind}-${mode}.webp`), Buffer.from(r.data, 'base64')); console.log(kind, mode, fs.statSync(path.join(out, `${kind}-${mode}.webp`)).size)
  })))
  await b.close()
})()
