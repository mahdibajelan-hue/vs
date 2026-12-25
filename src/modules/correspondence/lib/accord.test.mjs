import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ACCEPT, ACCORD_BODY, clauses, explainAccord, scopeText } from './accord.ts'

const c = clauses(ACCORD_BODY)
assert.equal(c.filter((x) => x.no).length, 9); assert.equal(c[1].head, 'نشانی رسمی'); assert.ok(!c[0].no && !c.at(-1).no)
assert.deepEqual(clauses('1) متن ساده\n\n  دو  '), [{ no: '1', head: '', text: 'متن ساده' }, { no: '', head: '', text: 'دو' }])
assert.ok(ACCORD_BODY.length > 100 && ACCORD_BODY.length < 20000)
// the words the party sees, those of the record and those of the paper are the same
for (const f of ['correspondence/011_accords.sql', 'functions/esign/models.ts']) assert.ok(readFileSync(new URL(`../../../../supabase/${f}`, import.meta.url), 'utf8').includes(ACCEPT), f)
assert.match(explainAccord('P0001: accord_exists'), /در جریان/); assert.match(explainAccord('x'), /دوباره/); assert.match(scopeText('الف'), /الف/); assert.match(scopeText(null), /همهٔ/)
