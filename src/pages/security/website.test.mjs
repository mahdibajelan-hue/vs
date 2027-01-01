// The public site (website/): it builds, its links lead somewhere, and its SMS texts are the system's own.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { smsTemplates } from './smsTemplates.ts'
const dir = mkdtempSync(join(tmpdir(), 'farin-site-'))
try {
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'website/build.mjs', dir])
  const pages = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
  assert.ok(pages['about.html'] && pages['privacy.html'], 'the addresses given to SMS.ir and to Google stay')
  for (const [f, h] of Object.entries(pages)) {
    for (const [, u] of h.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https:/.test(u)) { assert.ok(u.startsWith('https://farin-pmis.ir/'), `${f}: ${u}`); continue }
      const [path, id] = u.replace(/\?.*?(?=#|$)/, '').split('#'), file = path || f
      if (file === './' || file.startsWith('favicon')) continue
      assert.ok(existsSync(join(dir, file)), `${f}: ${u} leads nowhere`)
      if (id) assert.ok((pages[file] ?? '').includes(`id="${id}"`), `${f}: ${u} has no target`)
    }
    assert.match(h, /connect-src 'none'/); assert.equal(h.match(/<h1/g).length, 1, `${f}: one h1`)
    assert.ok(!/\b09\d{9}\b|شرکت مهندسی و توسعه/.test(h), `${f}: no phone number and no company`)
  }
  const plain = pages['sms-templates.html'].replace(/<\/?(?:mark|bdi)>/g, '')
  for (const t of smsTemplates('https://farin-pmis.ir/')) assert.ok(plain.includes(`<div class="code">${t.text}</div>`), `the page shows the system's text of ${t.kind}`)
} finally { rmSync(dir, { recursive: true, force: true }) }
