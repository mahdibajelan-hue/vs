import assert from 'node:assert/strict'
import { nearProjects, sizes } from './hearing.ts'

assert.equal(sizes('خط چهل و هشت اینچ عقب است'), 'خط ۴۸ اینچ عقب است'); assert.equal(sizes('سی و شش اینچی'), '۳۶ اینچی'); assert.equal(sizes('یک و دو اینچ'), 'یک و دو اینچ'); assert.equal(sizes('دو پروژه'), 'دو پروژه'); assert.equal(sizes('ده اینچ؟'), '۱۰ اینچ؟')
const list = [{ id: 'A', name: 'احداث خط انتقال گاز ۴۸ اینچ کویر–ساحل' }, { id: 'B', name: 'ایستگاه تقویت فشار گاز سپیدرود' }]
assert.deepEqual(nearProjects('وضعیت ایستگاه سفیدرود چطور است', list), ['B']); assert.deepEqual(nearProjects('پروژهٔ صاحل چطوره', list), ['A']); assert.deepEqual(nearProjects('قیمت دلار چند است', list), []); assert.deepEqual(nearProjects('وضعیت پروژه‌ها', list), [])
