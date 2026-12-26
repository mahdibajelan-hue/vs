// Draws the pictures of the supply page:
//   npx esbuild scripts/supply-scene/scene.js --bundle --format=iife --outfile=/tmp/supply.out.js
//   node scripts/supply-scene/render.cjs /tmp/supply.out.js <folder> [width] '{"none":..,"mill":..,"road":..,"wait":..,"store":..,"used":..}'
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = Number(process.argv[4] || 2880), H = Math.round(W / 2.4), out = process.argv[3], n = JSON.parse(process.argv[5]), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  await Promise.all((process.env.MODES || 'day,night').split(',').map(async (mode) => {
    const p = await b.newPage(); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); await p.addScriptTag({ path: process.argv[2] })
    const u = await p.evaluate(([m, w, h, k]) => window.make(m, w, h, k), [mode, W, H, n]); fs.writeFileSync(path.join(out, `${mode}-${W}.webp`), Buffer.from(u.url.split(',')[1], 'base64')); console.log(mode, JSON.stringify(u.at))
  }))
  await b.close()
})()
