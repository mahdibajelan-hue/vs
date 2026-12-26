import test from 'node:test'
import assert from 'node:assert/strict'
import { itemNo, itpCode, parseItp } from './parse.ts'

// made-up plans with the shapes met in real workbooks; no real plan is kept in this repository
const HEAD = [['', 'X', 'Inspection and test plan', '', '', '', 'Doc No: T-01'], ['', '', 'Equipment Description: SAMPLE VALVE', '', '', '', 'Rev: 0'], ['', '', 'Reference Standard/Specification: STD-1'],
  ['Item', 'Activity/Test', 'Procedure No', 'Reference Document', 'Acceptance Criteria', 'Inspection Frequency', 'Inspection Activities', '', '', 'Remarks'], ['', '', '', '', '', '', 'M', 'C', 'T', '']]
const R = (no, title, m = '', c = '', t = '', o = {}) => [no, title, '', o.ref ?? '', o.crit ?? '', '', m, c, t, o.rem ?? '']
const plan = (rows, merges) => parseItp([{ name: 'ITP QCP', rows: [...HEAD, ...rows], merges }], 'VALVE-REV.3.xlsx')[0]

test('numbers and codes are read however they are written', () => {
  assert.deepEqual(['1-1', '13..1', '5..4.5', '۲‐۳', 'A', 'Note', ''].map(itemNo), ['1.1', '13.1', '5.4.5', '2.3', 'A', '', ''])
  assert.deepEqual(['w', 'R,A', 'RA', 'W&R/A', 'W-R', 'SW', '…', '', 'NDT REPORT'].map(itpCode), ['W', 'A/R', 'A/R', 'W/A/R', 'W/R', 'SW', '', '', null])
})
test('stages, points, lines that go on, and words in the code columns', () => {
  const p = plan([R('1', 'Meeting'), R('1-1', 'Order', 'H', 'H', 'H'), R('2', 'Tests'), R('2.1', 'Pressure', 'H', 'R', 'H', { crit: 'no leak' }), R('', 'and strength', '', '', '', { crit: 'at 1.5' }), R('2.2', 'NDT', 'H', 'R', 'NDT REPORT')])
  assert.deepEqual([p.title, p.docNo, p.rev, p.standard], ['SAMPLE VALVE', 'T-01', '0', 'STD-1'])
  assert.deepEqual(p.points.map((x) => [x.stage, x.stageTitle, x.no, x.title, x.m, x.c, x.t]), [['1', 'Meeting', '1.1', 'Order', 'H', 'H', 'H'], ['2', 'Tests', '2.1', 'Pressure and strength', 'H', 'R', 'H'], ['2', 'Tests', '2.2', 'NDT', 'H', 'R', '']])
  assert.equal(p.points[1].criteria, 'no leak at 1.5')
  assert.equal(p.points[2].remarks, 'NDT REPORT')
  assert.match(p.notes[0], /ویرایش 3 .*ویرایش 0/)
  assert.ok(p.notes.some((n) => n.includes('ستون بازرس')))
})
test('a code joined over several rows belongs to each; a wide line names the phase; a second table goes on', () => {
  const p = plan([R('1', 'Raw', 'H', 'R', 'R'), R('1.1', 'Plate'), R('1.2', 'Rod'), ['For the well'], R('1', 'Leak', 'H', 'W', 'H')],
    [...[6, 7, 8].map((c) => ({ s: { r: 5, c }, e: { r: 7, c } })), { s: { r: 8, c: 0 }, e: { r: 8, c: 9 } }])
  assert.deepEqual(p.points.map((x) => [x.no, x.c, x.t]), [['1', 'R', 'R'], ['1.1', 'R', 'R'], ['1.2', 'R', 'R'], ['2', 'W', 'H']])
  assert.equal(p.points[3].stageTitle, 'For the well — Leak')
})
test('an extra column of parts, and two plans in one workbook', () => {
  const rows = [['Item', 'Activity/Test', '', 'Procedure No', 'Reference Document', 'Acceptance Criteria', 'Inspection Frequency', 'Inspection Activities', '', '', 'Remarks'], ['', '', '', '', '', '', '', 'M', 'C', 'T'],
    ['1', 'HOUSING', 'MATERIAL', '', '', '', '', 'H', 'R', 'R'], ['', '', 'SIZE', '', '', '', '', 'H', 'R', 'W'], ['2', 'TORQUE', '', '', '', '', '', 'H', 'W', 'H']]
  const two = parseItp([{ name: 'ITP(A)', rows }, { name: 'Description', rows: [['Hold Point (H): …']] }, { name: 'ITP(B)', rows }])
  assert.equal(two.length, 2)
  assert.deepEqual(two[0].points.map((x) => [x.no, x.title, x.t]), [['1', 'HOUSING — MATERIAL', 'R'], ['1/2', 'HOUSING — SIZE', 'W'], ['2', 'TORQUE', 'H']])
})
test('rows under one joined activity take their name from the next column', () => {
  const p = plan([R('2', 'Design', 'H', 'R', 'R', { ref: 'Calculation' }), R('', '', 'H', 'A', 'R', { ref: 'Heat treatment procedure', crit: 'STD' })])
  assert.deepEqual(p.points.map((x) => [x.no, x.title, x.reference]), [['2', 'Design', 'Calculation'], ['2/2', 'Heat treatment procedure', '']])
  assert.ok(p.notes.some((n) => n.includes('ستون کناری')))
})
test('the release note and the final book hold nothing back; packing does', () => {
  const p = plan([R('1', 'Inspection Release Note', 'H', 'H', 'H'), R('2', 'Final Book', 'H', 'H', 'H'), R('3', 'Packing after release note', 'H', 'W', 'W')])
  assert.deepEqual(p.points.map((x) => x.release), [true, true, false])
})
