// Draws the pictures of the execution page into <folder>: <mode>.webp (the empty land), <mode>-work.webp (every span's and crane's patch, packed)
// and <mode>.json ({ key: [[sx, sy, w, h, x, y], …] }, in points of the 2880 x 1200 picture):
//   npx esbuild scripts/build-scene/scene.js --bundle --format=iife --outfile=/tmp/build.out.js
//   MODES=day node scripts/build-scene/render.cjs /tmp/build.out.js <folder>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = 2880, H = 1200, out = process.argv[3], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), save = (n, u) => fs.writeFileSync(path.join(out, n), Buffer.from(u.split(',')[1], 'base64'))
  await Promise.all((process.env.MODES || 'day,night').split(',').map(async (mode) => {
    const p = await b.newPage(); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); await p.addScriptTag({ path: process.argv[2] })
    save(`${mode}.webp`, (await p.evaluate(([m, w, h]) => window.make(m, w, h), [mode, W, H])).url); console.log(mode, 'land')
    const all = {}; for (const k of ['ghost', 'work']) { const t = Date.now(); for (const [n, x] of Object.entries(await p.evaluate((k) => window.patches(k), k))) if (x.length) all[n] = x; console.log(mode, k, Date.now() - t) }
    const r = await p.evaluate(async (all) => {
      const list = Object.entries(all).flatMap(([k, a]) => a.map((x, i) => x && { ...x, k, i })).filter(Boolean).sort((a, b) => b.h - a.h), WW = 2600; let x = 0, y = 0, row = 0; const at = {}
      for (const s of list) { if (x + s.w + 2 > WW) { x = 0; y += row + 2; row = 0 } s.sx = x; s.sy = y; x += s.w + 2; row = Math.max(row, s.h) }
      const c = document.createElement('canvas'); c.width = WW; c.height = y + row; const q = c.getContext('2d')
      for (const s of list) { const i = new Image(); i.src = s.url; await i.decode(); q.drawImage(i, s.sx, s.sy) }
      for (const k in all) at[k] = all[k].map(() => [0, 0, 0, 0, 0, 0]); for (const s of list) at[s.k][s.i] = [s.sx, s.sy, s.w, s.h, s.x, s.y]
      return { at, url: c.toDataURL('image/webp', .86), size: [c.width, c.height] }
    }, all)
    save(`${mode}-work.webp`, r.url); fs.writeFileSync(path.join(out, `${mode}.json`), JSON.stringify(r.at)); console.log(mode, r.size)
  }))
  await b.close()
})()
