// Draws src/modules/projectMetrics/climb/face.webp:  node scripts/climb-scene/render.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const b = await chromium.launch(), p = await b.newPage(); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message))
  await p.setContent(''); await p.addScriptTag({ path: path.join(__dirname, 'face.js') }); const u = await p.evaluate(() => window.face())
  fs.writeFileSync(path.join(__dirname, '../../src/modules/projectMetrics/climb/face.webp'), Buffer.from(u.split(',')[1], 'base64')); await b.close()
})()
