import test from 'node:test'
import assert from 'node:assert/strict'
import { reachable } from './storageLink.ts'

test('a link made inside the server is put on the address of the app', () => {
  const p = '/storage/v1/object/sign/sv-faces/a/b.jpg?token=x.y'
  assert.equal(reachable('http://kong:8000' + p, 'https://site.ir'), 'https://site.ir' + p)
  assert.equal(reachable('http://kong:8000' + p, 'https://site.ir/api/'), 'https://site.ir/api' + p)
  assert.equal(reachable('https://x.supabase.co' + p, 'https://x.supabase.co'), 'https://x.supabase.co' + p)
  assert.equal(reachable(null, 'https://site.ir'), null)
})
