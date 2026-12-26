// Draws the two pictures of the gates page:
//   npx esbuild scripts/gates-scene/scene.js --bundle --format=iife --outfile=/tmp/gates.out.js
//   node scripts/gates-scene/render.cjs /tmp/gates.out.js <folder> [width]
//   then into src/modules/stagegate/gates: <mode>-2560.webp as it is, <mode>-1920.webp by: convert in.webp -filter Lanczos -resize 1920x1080 -quality 80 out.webp;
//   spots.json and a 32x18 blur of each picture go into gatesScene.ts
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = Number(process.argv[4] || 2560), H = Math.round(W * 9 / 16), out = process.argv[3], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)))
  for (const mode of (process.env.MODES || 'day,night').split(',')) {
    await p.setContent('<style>*{margin:0}</style>'); await p.addScriptTag({ path: process.argv[2] })
    const spots = await p.evaluate(([m, w, h, d]) => window.make(m, w, h, d), [mode, W * 1.5, H * 1.5, 260000]); fs.writeFileSync(path.join(out, 'spots.json'), spots)
    const u = await p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', .84) }, [W, H]); fs.writeFileSync(path.join(out, mode + '.webp'), Buffer.from(u.split(',')[1], 'base64'))
  }
  await b.close()
})()
