// Run: npx tsx src/components/Auth/radar/line/line.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GROUP, layLine, matches, panelTop } from './lineModel.ts'

const counts = [4, 9, 5, 3, 4]
for (const h of [600, 720, 900, 1080, 1440]) {
  const l = layLine(counts, h), all = l.stops.flat()
  assert.deepEqual(l.stops.map((s) => s.length), counts)
  assert.ok(all.every((y, i) => !i || y > all[i - 1]), 'in order')
  assert.ok(all[0] >= 74 && all.at(-1) <= h - 66 + 0.01, `inside the window at ${h}`)
  assert.ok(all.every((y, i) => !i || y - all[i - 1] >= l.size - 0.01), 'no stop covers the next')
  assert.ok(l.stops[1][0] - l.stops[0].at(-1) > l.stops[1][1] - l.stops[1][0], 'a break between the groups')
}
assert.ok(layLine([1], 900).stops[0][0] > 74); assert.equal(layLine([1, 1], 900).stops[1][0] < 200, true)
assert.equal(panelTop(100, 400, 900), 12); assert.equal(panelTop(850, 400, 900), 488); assert.equal(panelTop(450, 400, 900), 250)
assert.ok(matches('چرخهٔ عمر (Stage-Gate)', 'stage')); assert.ok(matches('آزمایش‌ها (هیدروتست)', 'آزمایش ها')); assert.ok(!matches('مدیریت ریسک', 'مالی'))

// every entry and every group of the menu has its icon, its name and its colour here
const nav = readFileSync(new URL('../projectNav.ts', import.meta.url), 'utf8').split('PROJECT_NAV')[1].split('\n]\n')[0]
const icons = readFileSync(new URL('./lineIcons.tsx', import.meta.url), 'utf8').split('LINE_ICON')[1], css = readFileSync(new URL('./line.css', import.meta.url), 'utf8')
for (const [, id] of nav.matchAll(/^ {4}\{ id: '(\w+)'/gm)) assert.match(icons, new RegExp(`\\b${id}:`), `icon of ${id}`)
for (const [, id] of nav.matchAll(/^ {2}\{ id: '(\w+)'/gm)) { assert.ok(GROUP[id], `look of ${id}`); assert.equal(css.split(`--pl-${id}:`).length, 3, `colours of ${id}, dark and light`) }
console.log('radar/line: all assertions passed')
