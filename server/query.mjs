import { fields, statuses, regions } from './seed.mjs'
export const columns = [...fields.slice(0, -1), 'amount']
const numeric = new Set(['id', 'quantity', 'price', 'amount'])
const operators = {
  eq: '=',
  ne: '<>',
  gt: '>',
  lt: '<',
  gte: '>=',
  lte: '<=',
  contains: 'LIKE',
  starts: 'LIKE',
}
export function check(test, message = 'Invalid query', code = 400) {
  if (!test) throw Object.assign(new Error(message), { status: code })
}
const col = (k) => {
  check(columns.includes(k), 'Unknown field')
  return '[' + k + ']'
}
const escape = (s) => s.replace(/[~_%\[]/g, (c) => '~' + c)
export function plan(q) {
  const {
    offset = 0,
    limit = 100,
    search = '',
    filters = [],
    logic = 'and',
    sort = [],
    scope,
    group,
  } = q
  check(
    Number.isInteger(offset) &&
      offset >= 0 &&
      offset <= 1000000000 &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 500,
  )
  check(
    typeof search === 'string' &&
      search.length <= 150 &&
      Array.isArray(filters) &&
      filters.length <= 12 &&
      Array.isArray(sort) &&
      sort.length <= 6 &&
      ['and', 'or'].includes(logic),
  )
  const args = []
  const bind = (v) => {
    args.push(v)
    return '@atlas' + (args.length - 1)
  }
  const parts = []
  if (search.trim()) {
    const term = search.trim().replace(/^#?(ORD-)?(?=\d+$)/i, '')
    if (/^\d{1,9}$/.test(term)) parts.push('[id]=' + bind(Number(term)))
    else {
      const b = bind('%' + escape(term) + '%')
      parts.push(
        '(' +
          ['customer', 'owner', 'region', 'product', 'status', 'notes']
            .map((f) => col(f) + ' LIKE ' + b + " ESCAPE '~'")
            .join(' OR ') +
          ')',
      )
    }
  }
  function condition({ field, op, value }) {
    const name = col(field)
    check(
      typeof op === 'string' &&
        Object.hasOwn(operators, op) &&
        typeof value === 'string' &&
        value.length <= 400,
      'Invalid condition',
    )
    if (['contains', 'starts'].includes(op)) {
      check(!numeric.has(field), 'Choose a numeric operator')
      return name + ' LIKE ' + bind((op === 'contains' ? '%' : '') + escape(value) + '%') + " ESCAPE '~'"
    }
    const val = numeric.has(field) ? Number(value) : value
    if (numeric.has(field))
      check(value.trim() && Number.isFinite(val) && Math.abs(val) < 1e15, 'Invalid number')
    return name + ' ' + operators[op] + ' ' + bind(val)
  }
  if (filters.length)
    parts.push('(' + filters.map(condition).join(logic === 'and' ? ' AND ' : ' OR ') + ')')
  if (scope) parts.push(condition({ ...scope, op: 'eq' }))
  const where = parts.length ? ' WHERE ' + parts.join(' AND ') : ''
  const from = ' FROM dbo.AtlasOrders' + where
  const aggregate =
    'COUNT_BIG(*) AS [count],COALESCE(SUM(CONVERT(bigint,quantity)),0) AS quantity,COALESCE(SUM(amount),0) AS amount'
  const totals = 'SELECT ' + aggregate + from
  check(
    !group || ['customer', 'region', 'status', 'product', 'owner'].includes(group),
    'Unsupported grouping',
  )
  const groupSQL = group
    ? 'SELECT TOP (501) ' +
      col(group) +
      ' AS [key],' +
      aggregate +
      from +
      ' GROUP BY ' +
      col(group) +
      ' ORDER BY ' +
      col(group)
    : null
  const order = sort.map((s) => col(s.id) + (s.desc ? ' DESC' : ' ASC'))
  check(new Set(sort.map((s) => s.id)).size === sort.length)
  if (!order.length) order.push('[sortKey] ASC')
  else if (!sort.some((s) => s.id === 'id')) order.push('id ASC')
  const base =
    'SELECT ' + columns.map(col).join(',') + ',revision' + from + ' ORDER BY ' + order.join(', ')
  // Page a narrow set of keys first. Only hydrate the matching rows.
  const window =
    ' ORDER BY ' + order.join(', ') + ' OFFSET ' + offset + ' ROWS FETCH NEXT ' + limit + ' ROWS ONLY'
  const page =
    offset < 10000
      ? base + ' OFFSET ' + offset + ' ROWS FETCH NEXT ' + limit + ' ROWS ONLY'
      : 'SELECT ' +
        columns.map(col).join(',') +
        ',revision FROM dbo.AtlasOrders WHERE id IN (SELECT id' +
        from +
        window +
        ') ORDER BY ' +
        order.join(', ')
  return { page, base, args, totals, groupSQL }
}
export function validateChanges(changes) {
  check(
    Array.isArray(changes) && changes.length > 0 && changes.length <= 500,
    'Edit between 1 and 500 rows at once',
  )
  const ids = new Set()
  for (const { id, revision, patch } of changes) {
    check(
      Number.isSafeInteger(id) && Number.isSafeInteger(revision) && !ids.has(id),
      'Invalid row or version',
    )
    ids.add(id)
    check(patch && typeof patch === 'object' && Object.keys(patch).length)
    for (const [key, v] of Object.entries(patch)) {
      if (key === 'quantity')
        check(Number.isInteger(v) && v >= 1 && v <= 999999, 'Quantity must be between 1 and 999,999')
      else if (key === 'price')
        check(
          typeof v === 'number' &&
            v >= 0 &&
            v < 1e8 &&
            Math.abs(v * 100 - Math.round(v * 100)) < 0.00001,
          'Invalid unit price',
        )
      else if (key === 'status') check(statuses.includes(v), 'Invalid status')
      else if (key === 'region') check(regions.includes(v), 'Invalid region')
      else {
        const max = { customer: 90, product: 90, owner: 60, notes: 400 }
        check(
          Object.hasOwn(max, key) &&
            typeof v === 'string' &&
            v.length <= max[key] &&
            (key === 'notes' || v.trim()),
          'Invalid or read-only column',
        )
      }
    }
  }
  return changes
}
