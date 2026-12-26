import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// The build's CSS minifier folds «font: … ; font-stretch: …» into one shorthand with a percentage, which browsers refuse: the
// whole font is then lost, and only in the built app, never in development. (It happened to the names cut out of the land.)
const bad = []
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.css')) for (const m of readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/(^|[;\s])font\s*:/.test(m[2]) && /font-stretch\s*:/.test(m[2])) bad.push(`${p}: ${m[1].trim()}`) } }
walk('src')
assert.deepEqual(bad, [])
