import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:5175'
const download = async (query) =>
  fetch(origin + '/api/export', {
    method: 'POST',
    headers: { origin },
    body: new URLSearchParams({ query: JSON.stringify(query) }),
  })
const response = await download({
  offset: 3000,
  limit: 25,
  filters: [{ field: 'id', op: 'lte', value: '5000' }],
  columns: ['id', 'quantity', 'status'],
})
assert.equal(response.status, 200)
assert.match(response.headers.get('content-type'), /^text\/csv/)
const [header, ...rows] = (await response.text()).trim().split(/\r?\n/)
assert.equal(header, '"id","quantity","status"')
assert.equal(rows.length, 5000)
assert.equal(new Set(rows.map((r) => r.split(',')[0])).size, 5000)
assert.equal((await download({ columns: ['unknown'] })).status, 400)
console.log('CSV streamed all 5,000 matches in the requested column order')
