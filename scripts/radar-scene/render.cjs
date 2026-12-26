// Draws src/components/Auth/radar/network/air.webp from the model in air.js:
//   npx esbuild scripts/radar-scene/air.js --bundle --format=iife --outfile=/tmp/air.out.js
//   node scripts/radar-scene/render.cjs /tmp/air.out.js   (DAY=1 and another file name: the same country by day, for the project map)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = 2880, H = 1620, k = Number(process.env.SS || 1.5), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)))
  await p.setContent('<style>*{margin:0}</style>'); await p.addScriptTag({ path: process.argv[2] })
  console.log('towns', await p.evaluate(([w, h, d]) => window.air(w, h, 420000, d), [W * k, H * k, !!process.env.DAY]))
  const u = await p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', 0.82) }, [W, H])
  fs.writeFileSync(process.argv[3] || path.join(__dirname, '../../src/components/Auth/radar/network/air.webp'), Buffer.from(u.split(',')[1], 'base64')); await b.close()
})()
