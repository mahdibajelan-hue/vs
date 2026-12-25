// Draws src/components/Auth/launchpad/home/scene.webp from the 3D model in scene.js:
//   npx esbuild scripts/home-scene/scene.js --bundle --format=iife --outfile=/tmp/scene.out.js
//   node scripts/home-scene/render.cjs /tmp/scene.out.js
// It prints where the flares' tips stand, as parts of the picture's width and height: they belong in DesktopHome.tsx.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = 2880, H = 1620, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => console.log(e.message))
  await p.setContent('<style>*{margin:0}</style>'); await p.addScriptTag({ path: process.argv[2] })
  console.log(await p.evaluate(([w, h]) => { window.SS = 2; return window.make('night', w, h) }, [W, H]))
  const u = await p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', 0.86) }, [W, H])
  fs.writeFileSync(path.join(__dirname, '../../src/components/Auth/launchpad/home/scene.webp'), Buffer.from(u.split(',')[1], 'base64')); await b.close()
})()
