import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// runtimeConfig reads import.meta.env, which only the build knows
const dir = mkdtempSync(join(tmpdir(), 'va-'))
writeFileSync(join(dir, 'runtimeConfig.ts'), 'export const SUPABASE_URL = "https://x.test"\n')
writeFileSync(join(dir, 'viewAs.ts'), readFileSync(new URL('./viewAs.ts', import.meta.url), 'utf8').replace("'./runtimeConfig'", "'./runtimeConfig.ts'"))
const { refusal } = await import(join(dir, 'viewAs.ts'))

test('reading goes out; anything that could write does not', () => {
  for (const [m, p] of [['GET', '/rest/v1/rm_risks'], ['POST', '/rest/v1/rpc/my_profile'], ['GET', '/storage/v1/object/a/b.pdf'], ['POST', '/storage/v1/object/sign/a/b.pdf'], ['POST', '/auth/v1/token'], ['GET', '/auth/v1/user']]) assert.equal(refusal(m, p), null, `${m} ${p}`)
  for (const [m, p] of [['POST', '/rest/v1/rm_risks'], ['PATCH', '/rest/v1/rm_risks'], ['DELETE', '/rest/v1/rm_risks'], ['POST', '/functions/v1/esign'], ['GET', '/functions/v1/x'], ['POST', '/storage/v1/object/a/b.pdf'], ['DELETE', '/storage/v1/object/a'], ['PUT', '/auth/v1/user'], ['POST', '/auth/v1/logout'], ['POST', '/auth/v1/factors'], ['POST', '/graphql/v1']]) assert.ok(refusal(m, p), `${m} ${p}`)
})
