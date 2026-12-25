import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toRecord, scoreName, buildQueries } from './turkpatent.js'
import { naceToNice } from './nace.js'

test('scoring', () => {
  assert.ok(scoreName('trendiol', 'trendyol') >= 90)
  assert.ok(scoreName('trendiol', 'anadolu süt') < 50)
  assert.equal(scoreName('seker', 'ŞEKER'), 100)
  for (const name of ['trendyol cloud', 'trendyolmilla']) {
    const p = scoreName('trendyol', name)
    assert.ok(p >= 80 && p < 100, `${name}: ${p}`)
  }
})

test('query generation', () => {
  for (const name of ['trendiol', 'abc', 'a b c', 'Mavi Kaktüs Yazılım']) {
    const q = buildQueries(name)
    assert.ok(q.length >= 1 && q.length <= 6)
    assert.equal(new Set(q.map((s) => s.toLowerCase())).size, q.length)
    assert.ok(q.every((s) => s.replace(/ /g, '').length >= 3))
  }
  assert.ok(buildQueries('trendiol').includes('trendyol'))
  assert.ok(buildQueries('seker').includes('şeker'))
  assert.ok(buildQueries('şeker').includes('seker'))
})

test('record: well-known mark and empty status', () => {
  const record = toRecord({ niceClasses: '99 / *', state: '' })
  assert.equal(record.wellKnown, true)
  assert.equal(record.status, null)
  assert.deepEqual(record.niceClasses, [])
})

test('multi-word names are also searched and scored by word', () => {
  assert.ok(['mavi', 'deniz'].every((w) => buildQueries('mavi deniz').includes(w)))
  assert.ok(scoreName('mavi deniz', 'deniz') > scoreName('mavi deniz', 'kartal'))
  assert.ok(scoreName('mavi deniz', 'deniz') < scoreName('mavi deniz', 'mavi denis'))
})

test('longest NACE prefix wins, invalid code throws', () => {
  assert.deepEqual(naceToNice(['47.91', '62.01.01', '96.21']).map((e) => e.nice), [[35], [42, 9], [44]])
  for (const code of ['4', 'abc', '99']) assert.throws(() => naceToNice([code]))
})
