// Draws the two pictures of the line workbench's page:
//   npx esbuild scripts/spread-scene/scene.js --bundle --format=iife --outfile=/tmp/spread.out.js
//   node scripts/spread-scene/render.cjs /tmp/spread.out.js <folder> [width]
//   then into src/modules/execution/spread/art: <mode>-2880.webp as it is, <mode>-1920.webp by: convert in.webp -filter Lanczos -resize 1920x -quality 80 out.webp
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = Number(process.argv[4] || 2880), H = Math.round(W * 46 / 130), out = process.argv[3], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  await Promise.all(['day', 'night'].map(async (mode) => {
    const p = await b.newPage(); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); await p.addScriptTag({ path: process.argv[2] })
    const u = await p.evaluate(([m, w, h]) => window.make(m, w, h), [mode, W, H]); fs.writeFileSync(path.join(out, `${mode}-${W}.webp`), Buffer.from(u.split(',')[1], 'base64'))
  }))
  await b.close()
})()
