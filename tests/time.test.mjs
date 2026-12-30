import test from 'node:test'
import assert from 'node:assert/strict'
import { localDateKey, isSameLocalDay, coerceEpochMs, isoOrEmpty, resolveDateKey } from '../src/time.js'

test('localDateKey uses the configured timezone, not UTC', () => {
  assert.equal(localDateKey(Date.parse('2026-12-30T15:59:59Z'), 'Asia/Shanghai'), '2026-12-30')
  assert.equal(localDateKey(Date.parse('2026-12-30T16:00:00Z'), 'Asia/Shanghai'), '2026-12-31')
  assert.equal(localDateKey(Date.parse('2026-12-30T16:00:00Z'), 'UTC'), '2026-12-30')
})

test('isSameLocalDay compares calendar days in the chosen zone', () => {
  const morning = Date.parse('2026-12-30T01:00:00Z') // 09:00 Shanghai
  const late = Date.parse('2026-12-30T15:59:59Z') // 23:59:59 Shanghai
  const next = Date.parse('2026-12-30T16:00:00Z') // 00:00 next day Shanghai
  assert.equal(isSameLocalDay(morning, late, 'Asia/Shanghai'), true)
  assert.equal(isSameLocalDay(morning, next, 'Asia/Shanghai'), false)
  assert.equal(isSameLocalDay(morning, next, 'UTC'), true)
})

test('invalid timezone falls back without throwing', () => {
  assert.match(localDateKey(Date.now(), 'Not/AZone'), /^\d{4}-\d{2}-\d{2}$/)
})

test('coerceEpochMs handles seconds, milliseconds, ISO strings and garbage', () => {
  assert.equal(coerceEpochMs(1_788_496_795_000), 1_788_496_795_000)
  assert.equal(coerceEpochMs(1_788_496_795), 1_788_496_795_000)
  assert.equal(coerceEpochMs('1788496795000'), 1_788_496_795_000)
  assert.equal(coerceEpochMs('2026-12-30T00:00:00Z'), Date.parse('2026-12-30T00:00:00Z'))
  assert.equal(coerceEpochMs('not a date'), null)
  assert.equal(coerceEpochMs(null), null)
})

test('isoOrEmpty formats only valid timestamps', () => {
  assert.equal(isoOrEmpty(0), '')
  assert.equal(isoOrEmpty(null), '')
  assert.equal(isoOrEmpty(1_788_496_795_000), '2026-09-04T04:39:55.000Z')
})

test('resolveDateKey turns model arguments into a local calendar day', () => {
  const now = Date.parse('2026-12-30T15:59:59Z') // 23:59:59 in Shanghai
  assert.equal(resolveDateKey(undefined, now, 'Asia/Shanghai'), '2026-12-30')
  assert.equal(resolveDateKey('today', now, 'Asia/Shanghai'), '2026-12-30')
  assert.equal(resolveDateKey('今天', now, 'Asia/Shanghai'), '2026-12-30')
  assert.equal(resolveDateKey('yesterday', now, 'Asia/Shanghai'), '2026-12-29')
  assert.equal(resolveDateKey('昨天', now, 'Asia/Shanghai'), '2026-12-29')
  assert.equal(resolveDateKey('2026-11-03', now, 'Asia/Shanghai'), '2026-11-03')
})

test('resolveDateKey rejects impossible or natural-language-unparsed dates', () => {
  assert.throws(() => resolveDateKey('2026-02-30', Date.now(), 'UTC'), RangeError)
  assert.throws(() => resolveDateKey('last Tuesday', Date.now(), 'UTC'), RangeError)
  assert.throws(() => resolveDateKey('tomorrow', Date.now(), 'UTC'), RangeError)
})
