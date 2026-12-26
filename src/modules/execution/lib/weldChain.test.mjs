import assert from 'node:assert/strict'
import { buildChain, chainState, codesOf, firstFailed, minuteRounds } from './weldChain.ts'
const R = (date, result, o = {}, rep = date) => ({ date, reportId: rep, reportNo: rep, approved: true, detail: { result, ...o } })
// two films of one report: one radiography, the worse decides; after a rejection the next one is the film after repair
const a = minuteRounds([R('2026-01-01', 'acc', {}, 'a'), R('2026-01-01', 'rep', { defect: 'IP 12mm @6h · P 3mm' }, 'a'), R('2026-01-05', 'acc', { repairKind: 'RS' }, 'b')])
assert.deepEqual(a.map((x) => [x.round, x.verdict, x.codes]), [[0, 'repair', ['IP', 'P']], [1, 'accept', []]])
// accepted and read again: still the first round, the later reading holds
assert.deepEqual(minuteRounds([R('2026-01-01', 'acc'), R('2026-01-03', 'rep', { repairKind: 'CO' })]).map((x) => [x.round, x.verdict]), [[0, 'cut_out']])
assert.deepEqual(minuteRounds([R('2026-01-02', 'rep', { source: 'qc' }), R('2026-01-09', 'acc', { source: 'qc', round: 1 })]).map((x) => x.round), [0, 1])
// the interpretation on the film speaks for its round; the minute adds what has no film
const c = buildChain({ rt: [R('2026-01-01', 'acc'), R('2026-01-08', 'acc', { round: 1 })], repairs: [R('2026-01-04', '', { repairDone: 'done', stamp: 'W7' }), R('2026-01-04', '', { repairDone: 'done' }), R('2026-01-04', '', { repairDone: '' })], filmRounds: [{ round: 0, verdict: 'repair', at: '2026-01-02', signed: true }] })
assert.deepEqual([c.rounds.map((x) => [x.round, x.verdict, x.source]), c.repairs.map((x) => [x.round, x.by]), firstFailed(c), chainState(c)], [[[0, 'repair', 'film'], [1, 'accept', 'minute']], [[0, 'W7']], true, 'accepted'])
assert.equal(chainState(buildChain({ rt: [R('2026-01-01', 'rep')], repairs: [] })), 'repair_due')
assert.equal(chainState(buildChain({ rt: [R('2026-01-01', 'rep')], repairs: [R('2026-01-02', '', { repairDone: 'done' })] })), 'reshoot')
assert.equal(firstFailed(buildChain({ rt: [], repairs: [] })), null)
assert.deepEqual([codesOf('IPD 5mm'), codesOf('cm 12'), codesOf('Crack + slag')], [['IPD'], [], ['ESI', 'C']])
console.log('weld chain: ok')
