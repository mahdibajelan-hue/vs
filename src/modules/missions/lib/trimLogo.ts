/**
 * Carrier logos are often uploaded with a wide white (or transparent) margin, which makes them look small on the
 * travel card. The margin is cut off in the browser: the box of the pixels that are neither near-white nor transparent,
 * plus a little breathing room. `contentBox` is pure (tested); `trimLogo` does the canvas work.
 */
export interface Box { x: number; y: number; w: number; h: number }

/** the box of the "ink" pixels of an RGBA image, or null when the whole image is blank */
export function contentBox(px: Uint8ClampedArray | number[], w: number, h: number, whiteAbove = 240, alphaBelow = 16): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const a = px[i + 3]
      if (a < alphaBelow) continue
      if (px[i] >= whiteAbove && px[i + 1] >= whiteAbove && px[i + 2] >= whiteAbove) continue
      if (x < x0) x0 = x; if (x > x1) x1 = x
      if (y < y0) y0 = y; if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** the box grown by `pad` of its larger side, kept inside the image */
export function padBox(b: Box, w: number, h: number, pad = 0.04): Box {
  const p = Math.round(Math.max(b.w, b.h) * pad)
  const x = Math.max(0, b.x - p), y = Math.max(0, b.y - p)
  return { x, y, w: Math.min(w, b.x + b.w + p) - x, h: Math.min(h, b.y + b.h + p) - y }
}

const cache = new Map<string, Promise<string>>()
/** the logo without its blank margin, as a PNG data URL (the original URL when it is already tight; '' when it cannot be loaded or read) */
export function trimLogo(url: string): Promise<string> {
  const hit = cache.get(url)
  if (hit) return hit
  const job = new Promise<string>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight
        if (!w || !h) return resolve(url)
        const c = document.createElement('canvas'); c.width = w; c.height = h
        const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return resolve(url)
        g.drawImage(img, 0, 0)
        const box = contentBox(g.getImageData(0, 0, w, h).data, w, h)
        if (!box) return resolve(url)
        const b = padBox(box, w, h)
        // nothing worth cutting: keep the original file
        if (b.w * b.h > w * h * 0.92) return resolve(url)
        const o = document.createElement('canvas'); o.width = b.w; o.height = b.h
        o.getContext('2d')!.drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h)
        resolve(o.toDataURL('image/png'))
      } catch { resolve('') } // a logo served without CORS cannot go into the card picture: the card shows the carrier's icon
    }
    img.onerror = () => resolve('') // a logo that does not load: the card shows the carrier's icon instead of a broken image
    img.src = url
  })
  cache.set(url, job)
  return job
}
