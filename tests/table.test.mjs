import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memorySource, toCSV } from '../dist/source.js'
import { parseValue } from '../dist/edit.js'
import { plan, validateChanges } from '../server/query.mjs'
import { setupSQL } from '../server/seed.mjs'
import { readFileSync } from 'node:fs'

const rows = ['North', 'South', 'North'].map((region, i) => ({
  id: i + 1,
  revision: 1,
  region,
  units: i + 1,
}))
const query = { offset: 0, limit: 1, search: '', filters: [], logic: 'and', sort: [] }
const source = () => memorySource(rows, { sum: ['units'] })
test('group aggregates include rows beyond the page', async () => {
  const result = await source().query({ ...query, group: 'region', sort: [{ id: 'units', desc: true }] })
  assert.equal(result.total, 3)
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0].id, 3)
  assert.deepEqual(result.totals, { units: 6 })
  assert.deepEqual(result.groups[0], { key: 'North', count: 2, totals: { units: 4 } })
})
test('OR filters are scoped to the requested group', async () => {
  const filters = [
    { field: 'units', op: 'lt', value: '2' },
    { field: 'units', op: 'gt', value: '2' },
  ]
  const s = source()
  assert.equal((await s.query({ ...query, filters })).total, 0)
  assert.equal((await s.query({ ...query, filters, logic: 'or' })).total, 2)
  assert.equal(
    (await s.query({ ...query, filters, logic: 'or', scope: { field: 'region', value: 'South' } }))
      .total,
    0,
  )
})
test('a stale row cancels the entire local batch', async () => {
  const s = source()
  const edit = { id: 1, revision: 1, patch: { units: 5 } }
  await assert.rejects(s.update([edit, { ...edit, id: 2, revision: 0 }]))
  assert.deepEqual((await s.query(query)).rows[0], rows[0])
  assert.equal((await s.update([edit]))[0].revision, 2)
  await assert.rejects(s.update([edit]))
})
test('group moves preserve position and manual moves advance revisions', async () => {
  const s = source()
  await s.move(1, null, { field: 'region', value: 'East' }, 1)
  assert.equal((await s.query(query)).rows[0].region, 'East')
  await assert.rejects(s.move(1, 3, undefined, 1))
  await s.move(1, 3, undefined, 2)
  assert.deepEqual(
    (await s.query({ ...query, limit: 3 })).rows.map((r) => r.id),
    [2, 3, 1],
  )
})
test('CSV quotes line breaks and neutralizes formula-like text', () => {
  assert.equal(
    toCSV([{ name: ' =1+1', notes: 'a"b\nc', units: -2 }], ['name', 'notes', 'units']),
    '\ufeff"name","notes","units"\r\n"\' =1+1","a""b\nc","-2"',
  )
})
test('editing enforces field types, custom rules and options', () => {
  const f = {
    type: 'number',
    editable: true,
    label: 'Units',
    validate: (v) => (v < 0 ? 'Negative' : undefined),
  }
  assert.equal(parseValue(f, '1.5', {}), 1.5)
  for (const v of ['', '  ', '-1', 'Infinity', 'abc']) assert.throws(() => parseValue(f, v, {}))
  assert.throws(() => parseValue({ ...f, editable: false }, '2', {}))
  assert.throws(() => parseValue({ editable: true, options: ['East'], label: 'Region' }, 'West', {}))
})
test('the query builder binds search text, escapes LIKE and includes a stable tie-breaker', () => {
  const q = plan({ search: "O'Brien_100%", sort: [{ id: 'price', desc: true }], offset: 20000 })
  assert.deepEqual(q.args, ["%O'Brien~_100~%%"])
  assert.ok(!q.page.includes("O'Brien"))
  assert.match(q.page, /ORDER BY \[price\] DESC, id ASC/)
  assert.match(q.page, /OFFSET 20000 ROWS/)
  assert.ok(!q.base.includes('OFFSET'))
})
test('the API rejects unknown keys, bad limits and invalid writes', () => {
  for (const input of [
    { offset: -1 },
    { limit: 501 },
    { group: 'notes' },
    { sort: [{ id: 'hidden' }] },
    { filters: [{ field: 'quantity', op: 'contains', value: '1' }] },
  ])
    assert.throws(() => plan(input))
  const edit = { id: 1, revision: 0, patch: { quantity: 1, price: 1.95 } }
  assert.deepEqual(validateChanges([edit]), [edit])
  for (const patch of [
    { price: 1.005 },
    { revision: 2 },
    { quantity: 0 },
    { status: 'Unknown' },
    { amount: 50 },
    { customer: ' ' },
  ])
    assert.throws(() => validateChanges([{ ...edit, patch }]))
  assert.throws(() => validateChanges([edit, edit]))
})
test('checked-in database setup matches the generator', () => {
  const read = (p) => readFileSync(p, 'utf8').replaceAll('\r\n', '\n').trimEnd()
  assert.equal(read('server/setup.sql'), setupSQL() + '\n' + read('server/order.sql'))
})
