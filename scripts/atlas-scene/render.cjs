// Draws the pictures of the project map that no page has (scene.js), 800 x 1240, day and night:
//   npx esbuild scripts/atlas-scene/scene.js --bundle --format=iife --outfile=/tmp/atlas.out.js
//   node scripts/atlas-scene/render.cjs /tmp/atlas.out.js <folder> [bridge|pass]   → money-*.webp and risk-*.webp
// The other three are crops (crop.cjs) of the pages' own pictures: watch = the radar's air (radar-scene, its day by DAY=1),
// time = the twin's line with its works, photographed from the page without its names, assets = the corridor's fields.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = 800, H = 1240, k = Number(process.env.SS || 2), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)))
  for (const kind of (process.argv[4] || 'bridge,pass').split(',')) for (const mode of (process.env.MODES || 'day,night').split(',')) {
    await p.setContent('<style>*{margin:0}</style>'); await p.addScriptTag({ path: process.argv[2] }); await p.evaluate(([a, m, w, h, d]) => window.make(a, m, w, h, d), [kind, mode, W * k, H * k, Number(process.env.DROPS || 160000)])
    const u = await p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', .82) }, [W, H]); fs.writeFileSync(path.join(process.argv[3], `${kind}-${mode}.webp`), Buffer.from(u.split(',')[1], 'base64'))
  }
  await b.close()
})()
