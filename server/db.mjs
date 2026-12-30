import sql from 'mssql/msnodesqlv8.js'
import { plan, validateChanges, check } from './query.mjs'
let pending
export async function connect() {
  if (!pending) {
    const pool = new sql.ConnectionPool({
      connectionString:
        process.env.ATLAS_SQL_CONNECTION ||
        'Driver={ODBC Driver 18 for SQL Server};Server=localhost;Database=AtlasTableDemo;Trusted_Connection=Yes;Encrypt=Yes;TrustServerCertificate=Yes;',
      pool: { max: 8, min: 0, idleTimeoutMillis: 30000 },
      requestTimeout: 90000,
    })
    pool.on('error', (e) => console.error('SQL Server pool', e.message))
    pending = pool.connect().catch((e) => {
      pending = null
      throw e
    })
  }
  return pending
}
export async function close() {
  const p = await pending
  pending = null
  await p?.close()
}
export function request(pool, args) {
  const r = pool.request()
  args.forEach((value, index) =>
    r.input(
      'atlas' + index,
      typeof value === 'string'
        ? sql.NVarChar(500)
        : Number.isInteger(value) && Math.abs(value) < 2147483647
          ? sql.Int
          : sql.Decimal(24, 4),
      value,
    ),
  )
  return r
}
const cache = new Map()
let epoch = 0
export async function read(q, signal) {
  const pool = await connect()
  const start = performance.now()
  const { page, totals, groupSQL, args } = plan(q)
  const key = JSON.stringify([totals, groupSQL, args])
  const fetch = async (text) => {
    const r = request(pool, args)
    const abort = () => r.cancel()
    signal?.throwIfAborted()
    signal?.addEventListener('abort', abort, { once: true })
    try {
      return (await r.query(text)).recordset
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }
  const version = epoch
  const cached = cache.get(key)
  const [rows, [summary], groups] = await Promise.all([
    fetch(page),
    cached && cached.expires > Date.now() ? [cached.value] : fetch(totals),
    groupSQL ? fetch(groupSQL) : undefined,
  ])
  check(
    !groups || groups.length <= 500,
    'More than 500 groups. Add a filter or group by another column.',
  )
  if (!cached || cached.expires <= Date.now()) {
    if (cache.size > 80) cache.delete(cache.keys().next().value)
    if (version === epoch) cache.set(key, { value: summary, expires: Date.now() + 15000 })
  }
  return {
    rows,
    total: Number(summary.count),
    totals: summary,
    groups: groups?.map((g) => ({ key: String(g.key), count: Number(g.count), totals: g })),
    ms: Math.round(performance.now() - start),
    engine: 'SQL Server',
  }
}
// The entire paste succeeds or fails. A stale revision must never overwrite newer work.
export async function write(changes) {
  validateChanges(changes)
  const pool = await connect()
  const transaction = new sql.Transaction(pool)
  await transaction.begin()
  try {
    const results = []
    for (const { id, revision, patch } of [...changes].sort((a, b) => a.id - b.id)) {
      const args = [id, revision, ...Object.values(patch)]
      const set = Object.keys(patch)
        .map((k, i) => '[' + k + ']=@atlas' + (i + 2))
        .join(',')
      const r = request(transaction, args)
      const result = await r.query(
        'UPDATE dbo.AtlasOrders SET ' +
          set +
          ',revision=revision+1 OUTPUT inserted.id,inserted.revision WHERE id=@atlas0 AND revision=@atlas1',
      )
      check(
        result.recordset.length === 1,
        'Another edit changed this row. Refresh the table and try again.',
        409,
      )
      results.push(result.recordset[0])
    }
    await transaction.commit()
    epoch++
    cache.clear()
    return results
  } catch (e) {
    await transaction.rollback().catch(() => {})
    throw e
  }
}
export async function move({ id, target, group, revision }) {
  check(Number.isInteger(id) && Number.isInteger(revision) && id !== target)
  check((Number.isInteger(target) && target > 0) || (target === null && group))
  const patch = {}
  if (group) {
    check(
      ['customer', 'status', 'region', 'owner', 'product'].includes(group.field),
      'This grouping cannot be edited',
    )
    patch[group.field] = group.value
    validateChanges([{ id, revision, patch }])
  }
  const pool = await connect()
  const tx = new sql.Transaction(pool)
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE)
  try {
    const args = [id, revision]
    let update = ''
    if (target !== null) {
      args.push(target)
      update = 'manualOrder=@rank,'
    }
    const set = group ? '[' + group.field + ']=@atlas' + args.length + ',' : ''
    if (group) args.push(group.value)
    const rank =
      target === null
        ? ''
        : `
 DECLARE @src bigint=(SELECT sortKey FROM dbo.AtlasOrders WHERE id=@atlas0);
 DECLARE @dst bigint=(SELECT sortKey FROM dbo.AtlasOrders WHERE id=@atlas2);
 IF @src IS NULL OR @dst IS NULL THROW 51000,'Row not found',1;
 DECLARE @edge bigint;
 IF @src < @dst SELECT TOP 1 @edge=sortKey FROM dbo.AtlasOrders WHERE sortKey>@dst ORDER BY sortKey;
 ELSE SELECT TOP 1 @edge=sortKey FROM dbo.AtlasOrders WHERE sortKey<@dst ORDER BY sortKey DESC;
 SET @edge=ISNULL(@edge,@dst+CASE WHEN @src<@dst THEN 2000000000 ELSE -2000000000 END);
 IF ABS(@edge-@dst)<2 THROW 51001,'Rebalance required',1;
 DECLARE @rank bigint=@dst+(@edge-@dst)/2;
 `
    const out = await request(tx, args).query(
      rank +
        'UPDATE dbo.AtlasOrders SET ' +
        update +
        set +
        ' revision=revision+1 OUTPUT inserted.id,inserted.revision WHERE id=@atlas0 AND revision=@atlas1',
    )
    check(out.recordset.length === 1, 'This row has changed. Refresh and try again.', 409)
    await tx.commit()
    epoch++
    cache.clear()
    return out.recordset[0]
  } catch (e) {
    await tx.rollback().catch(() => {})
    if (e.number === 51001)
      check(false, 'No free position here. Choose another row or rebalance ranks.', 409)
    throw e
  }
}
