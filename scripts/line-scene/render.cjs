// Draws the pictures of the digital twin's page:
//   npx esbuild scripts/line-scene/scene.js --bundle --format=iife --outfile=/tmp/line.out.js
//   node scripts/line-scene/render.cjs /tmp/line.out.js <folder> [width]
// The pictures are turned over left to right, so the line starts at the right, as Persian is read.
// → <mode>-0.webp the whole view with the land untouched; <mode>-1/2/3.webp only the strip (the rest is see-through): welded, in the trench, restored; spots.json
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
;(async () => {
  const W = Number(process.argv[4] || 2560), H = Math.round(W * 9 / 16), out = process.argv[3], SS = Number(process.env.SS || 1.5), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  await Promise.all((process.env.MODES || 'day,night').split(',').map(async (mode) => {
    if (process.env.MACHINES !== '0') { const p = await b.newPage(); await p.addScriptTag({ path: process.argv[2] }); for (const k of ['weld', 'boom', 'dig']) { const u = await p.evaluate(([k, n]) => { window.machine(k, n); const c = document.createElement('canvas'); c.width = 200; c.height = 160; const x = c.getContext('2d'); x.translate(200, 0); x.scale(-1, 1); x.imageSmoothingQuality = 'high'; x.drawImage(document.querySelector('canvas'), 0, 0, 200, 160); return c.toDataURL('image/webp', .86) }, [k, mode === 'night']); fs.writeFileSync(path.join(out, `${mode}-${k}.webp`), Buffer.from(u.split(',')[1], 'base64')) } await p.close() }
    const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)))
    await p.setContent('<style>*{margin:0}</style>'); await p.addScriptTag({ path: process.argv[2] })
    const spots = await p.evaluate(([m, w, h, d]) => { window.own = window.make(m, w, h, d); const s = JSON.parse(window.own); for (const k in s) s[k] = s[k].map(([x, y]) => [+(1 - x).toFixed(4), y]); return JSON.stringify(s) }, [mode, W * SS, H * SS, Number(process.env.DROPS || 200000)]); fs.writeFileSync(path.join(out, 'spots.json'), spots)
    for (let k = 0; k < 4; k++) {
      const u = await p.evaluate(([w, h, k]) => {
        window.shot(k); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.translate(w, 0); x.scale(-1, 1); x.imageSmoothingQuality = 'high'
        if (k) { const s = JSON.parse(window.own), P = [...s.left, ...s.right.slice().reverse()]; x.fillStyle = x.strokeStyle = '#000'; x.lineJoin = 'round'; x.beginPath(); P.forEach(([a, b]) => x.lineTo(a * w, b * h)); x.closePath(); x.fill('nonzero'); x.lineWidth = w * .006; x.stroke(); x.beginPath(); s.top.forEach(([a, b]) => x.lineTo(a * w, b * h)); x.lineWidth = w * .012; x.stroke(); x.globalCompositeOperation = 'source-in' }
        x.drawImage(document.querySelector('canvas'), 0, 0, w, h); return c.toDataURL('image/webp', .84)
      }, [W, H, k]); fs.writeFileSync(path.join(out, `${mode}-${k}.webp`), Buffer.from(u.split(',')[1], 'base64'))
    }
  }))
  await b.close()
})()
