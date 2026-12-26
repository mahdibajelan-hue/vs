// Draws the pictures of the land page (src/modules/landacq/corridor) offline. One camera, many layers: the country around, the band
// of the route once for every kind of land, and the opened right of way; the page shows each parcel through its own window.
//   node scripts/corridor-scene/render.cjs            → art/*.webp and corridorScene.ts
const { chromium } = require('playwright'), fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '../..'), OUT = path.join(ROOT, 'src/modules/landacq/corridor'), JS = path.join(require('os').tmpdir(), 'corridor-scene.js')
const LAYERS = ['base', 'farm', 'garden', 'forest', 'range', 'desert', 'town', 'river', 'open'], SIZES = { s: 1680, l: 2720 }
;(async () => {
  const b0 = await require('rolldown').rolldown({ input: path.join(__dirname, 'scene.js'), resolve: { modules: [path.join(ROOT, 'node_modules')] } }); await b0.write({ file: JS, format: 'iife' })
  fs.mkdirSync(path.join(OUT, 'art'), { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), at = {}, blur = {}; let spots
  for (const [size, W] of Object.entries(SIZES)) await Promise.all(['day', 'night'].map(async (mode) => {
    const p = await b.newPage(); p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log(e.message)); await p.addScriptTag({ path: JS })
    await p.evaluate(([m, w]) => make(m, w, Math.round(w * .42)), [mode, W])
    const save = (n, u) => fs.writeFileSync(path.join(OUT, 'art', `${mode}-${n}-${size}.webp`), Buffer.from(u.split(',')[1], 'base64'))
    for (const n of LAYERS) save(n, await p.evaluate((x) => layer(x), n))
    for (const k of ['dozer', 'gate']) { const s = await p.evaluate(([x, w]) => sprites(x, w, Math.round(w * .8)), [k, Math.round(W * .075)]); save(k, s.img); if (size === 'l') at[k] = s.at }
    if (size === 's') blur[mode] = await p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = 40; c.height = 17; c.getContext('2d').drawImage(i, 0, 0, 40, 17); return c.toDataURL('image/webp', .5) }, await p.evaluate(() => layer('base')))
    spots = await p.evaluate(() => spots()); await p.close()
  }))
  await b.close()
  fs.writeFileSync(path.join(OUT, 'corridorScene.ts'), `/** Written by scripts/corridor-scene/render.cjs: where the route lies in its pictures, in percent of their width and height. */
/** along the route in 200 steps: the far edge of the band, the far edge of the right of way, its middle, its near edge, the near edge of the band (x and y of each) */
export const SPOTS: number[][] = ${JSON.stringify(spots)}
/** the top left corner of each of the 40 drawings of a moving piece (10 × 4 to a sheet) */
export const SPRITE_AT: Record<'dozer' | 'gate', number[][]> = ${JSON.stringify(at)}
/** shown until the picture arrives */
export const BLUR = ${JSON.stringify(blur)}
`)
})()
