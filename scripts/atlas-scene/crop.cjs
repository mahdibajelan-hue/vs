// Cuts an 800 x 1240 picture of the project map out of a wide one:
//   node scripts/atlas-scene/crop.cjs <in.webp|png> <out.webp> <x: middle of the cut, share of the width> [top, share of the height] [height, share of the height]
const { chromium } = require('playwright'), fs = require('fs')
;(async () => {
  const [, , from, to, x, top = '0', high = '1'] = process.argv, b = await chromium.launch(), p = await b.newPage()
  const u = await p.evaluate(async ([src, x, top, high]) => { const i = new Image(); i.src = src; await i.decode(); const W = 800, H = 1240, h = i.height * high, w = h * W / H, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, Math.max(0, Math.min(i.width - w, i.width * x - w / 2)), i.height * top, w, h, 0, 0, W, H); return c.toDataURL('image/webp', .82) }, [`data:image/${from.endsWith('png') ? 'png' : 'webp'};base64,${fs.readFileSync(from).toString('base64')}`, +x, +top, +high])
  fs.writeFileSync(to, Buffer.from(u.split(',')[1], 'base64')); await b.close()
})()
