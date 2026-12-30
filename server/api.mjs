import { read, write, move, request, connect } from './db.mjs'
import { plan, check, columns } from './query.mjs'
const quote = (value) => {
  let v = String(value ?? '')
  if (typeof value === 'string' && /^\s*[=+@-]/.test(v)) v = "'" + v
  return '"' + v.replaceAll('"', '""') + '"'
}
async function download(q, res) {
  const { base, args } = plan(q)
  const selected = q.columns || columns
  check(
    Array.isArray(selected) &&
      selected.length > 0 &&
      selected.length <= columns.length &&
      selected.every((k) => columns.includes(k)),
  )
  const r = request(await connect(), args)
  r.stream = true
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="orders.csv"',
    'Cache-Control': 'no-store',
  })
  res.write('\ufeff' + selected.map(quote).join(',') + '\r\n')
  res.on('close', () => {
    if (!res.writableEnded) r.cancel()
  })
  res.on('drain', () => r.resume())
  r.on('row', (row) => {
    if (!res.write(selected.map((k) => quote(row[k])).join(',') + '\r\n')) r.pause()
  })
  r.on('error', (err) => {
    console.error(err.message)
    res.destroy()
  })
  r.on('done', () => res.end())
  await r.query(base)
}
export async function handle(req, res) {
  const controller = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) controller.abort()
  })
  const reply = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  try {
    const path = req.url.split('?')[0]
    check(req.method === 'POST', 'Use POST', 405)
    check(
      /^127\.0\.0\.1:\d+$/.test(req.headers.host) &&
        (!req.headers.origin || req.headers.origin === 'http://' + req.headers.host),
      'Local requests only',
      403,
    )
    const form = path === '/export'
    check(
      req.headers['content-type']?.startsWith(
        form ? 'application/x-www-form-urlencoded' : 'application/json',
      ),
      'Unsupported request type',
      415,
    )
    if (form) check(req.headers.origin === 'http://' + req.headers.host, 'Local export only', 403)
    let text = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      text += chunk
      check(text.length <= 1000000, 'Request too large', 413)
    }
    let body
    try {
      body = JSON.parse(form ? new URLSearchParams(text).get('query') : text)
    } catch {
      check(false, 'Invalid JSON')
    }
    check(body && typeof body === 'object')
    if (path === '/query') reply(await read(body, controller.signal))
    else if (path === '/edit') reply(await write(body.changes))
    else if (path === '/move') reply(await move(body))
    else if (form) await download(body, res)
    else reply({ error: 'Unknown route' }, 404)
  } catch (e) {
    if (res.destroyed) return
    if (res.headersSent) {
      res.destroy()
      return
    }
    if (!e.status) console.error(e.message)
    reply(
      {
        error: e.status
          ? e.message
          : 'Could not reach AtlasTableDemo. Check SQL Server or open the local example.',
      },
      e.status || 500,
    )
  }
}
