import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, unlink, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { authenticate, provision } from '../server/auth.mjs'
const config = await readFile('.env', 'utf8').catch(() => '')
if (process.env.ATLAS_SQL_CONNECTION || config.includes('ATLAS_SQL_CONNECTION'))
  throw Error('Run only against the synthetic database')
const port = 5188,
  origin = 'http://127.0.0.1:' + port
const team = 'Test-' + randomBytes(8).toString('hex')
await mkdir('.qa', { recursive: true })
process.env.ATLAS_USERS_FILE = resolve('.qa', team + '-users.json')
const password = randomBytes(32).toString('hex')
let browser, child
const api = (path, body = {}, cookie = '', from = origin) =>
  fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: {
      origin: from,
      cookie,
      ...(path === 'export' ? {} : { 'content-type': 'application/json' }),
    },
    body:
      path === 'export' ? new URLSearchParams({ query: JSON.stringify(body) }) : JSON.stringify(body),
  })
const signIn = async (name) => {
  const r = await api('login', { name, password })
  assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Strict/)
  return cookie.split(';')[0]
}
try {
  await provision('reader', 'viewer', team, 'Canada', password)
  await provision('lead', 'admin', team, '', password)
  await provision('editor', 'editor', team, 'Japan', password)
  const key = randomBytes(32).toString('hex')
  const old = process.env.ATLAS_WINDOWS_KEY
  process.env.ATLAS_WINDOWS_KEY = key
  try {
    const windows = (secret) =>
      authenticate(
        { headers: { 'x-atlas-key': secret, 'x-atlas-user': 'READER' } },
        {},
        '/session',
        {},
        'https://internal.example',
      )
    await assert.rejects(windows(''), (err) => err.status === 401)
    const authenticated = await windows(key)
    assert.ok(
      authenticated.windows && authenticated.role === 'viewer' && authenticated.region === 'Canada',
    )
  } finally {
    if (old === undefined) delete process.env.ATLAS_WINDOWS_KEY
    else process.env.ATLAS_WINDOWS_KEY = old
  }
  console.log('Trusted Windows proxy identity mapping OK')
  child = spawn(process.execPath, ['server/serve.mjs'], {
    windowsHide: true,
    env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: origin, ATLAS_WINDOWS_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((ok, fail) => {
    child.stdout.once('data', ok)
    child.once('exit', () => fail(Error('Test server failed')))
  })
  assert.equal((await api('query')).status, 401)
  assert.equal((await api('query', {}, '', 'https://invalid.example')).status, 403)
  const reader = await signIn('reader'),
    admin = await signIn('lead'),
    editor = await signIn('editor')
  const { rows, totals } = await (await api('query', { limit: 10 }, reader)).json()
  assert.equal(rows.length, 10)
  assert.ok(
    rows.every(
      (r) => r.region === 'Canada' && !('amount' in r || 'price' in r || 'owner' in r || 'notes' in r),
    ),
  )
  assert.equal(totals.amount, undefined)
  assert.equal((await api('values', { distinct: 'price' }, reader)).status, 400)
  assert.equal((await api('summary', { group: 'owner' }, reader)).status, 400)
  const changes = [{ id: rows[0].id, revision: rows[0].revision, patch: { quantity: rows[0].quantity } }]
  assert.equal((await api('edit', { changes }, reader)).status, 403)
  assert.equal((await api('edit', { changes }, editor)).status, 409)
  assert.equal((await api('export', {}, reader)).status, 403)
  assert.equal((await api('history', {}, editor)).status, 403)
  const view = {
    name: 'Team orders',
    selections: { status: ['Delivered'] },
    hidden: ['notes'],
    rules: [{ field: 'quantity', op: 'gte', value: '2', tone: 'mint' }],
  }
  assert.equal((await api('views/save', { view, shared: true }, reader)).status, 403)
  assert.equal((await api('views/save', { view, shared: true }, admin)).status, 200)
  const [shared] = await (await api('views', {}, reader)).json()
  assert.equal(shared.mine, false)
  const restricted = await api('export', { ids: [rows[0].id], columns: ['id', 'region'] }, editor)
  assert.equal(restricted.status, 200)
  assert.equal((await restricted.text()).trim().split(/\r?\n/).length, 1)
  assert.deepEqual(shared.view.hidden, [])
  assert.equal((await api('views/remove', { id: shared.id }, reader)).status, 403)
  assert.equal((await api('views/remove', { id: shared.id }, admin)).status, 200)
  assert.ok(
    (await (await api('history', {}, admin)).json()).some(
      (e) => e.actor === 'lead' && e.action === 'remove view',
    ),
  )
  await api('logout', {}, reader)
  assert.equal((await api('query', {}, reader)).status, 401)
  console.log('Session, origin, region, role, column, sharing, history and logout checks OK')
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(7500)
  const outside = [],
    errors = [],
    visited = new Set()
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (e) => {
    if (e.type() === 'error' && !e.text().includes('401')) errors.push(e.text().slice(0, 170))
  })
  page.on('websocket', (ws) => outside.push(ws.url()))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) {
      visited.add(url.pathname)
      return route.continue()
    }
    outside.push(url.origin)
    return route.abort()
  })
  const index = await page.goto(origin)
  assert.match(index.headers()['content-security-policy'], /connect-src 'self'/)
  await page.getByLabel('Account').fill('reader')
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[role=grid][aria-busy=false] [data-index="0"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.getByRole('button', { name: 'Export' }).count(), 0)
  assert.doesNotMatch(await page.locator('.at-cols').innerText(), /Total|Unit price|Owner|Notes/)
  await page.locator('[placeholder="Search orders…"]').fill('Pine')
  await page.waitForResponse(
    (r) => r.url().endsWith('/summary') && r.request().postData()?.includes('Pine'),
  )
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('Pine')), false)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByLabel('Password').waitFor()
  await page.getByLabel('Account').fill('lead')
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.locator('[role=grid][aria-busy=false] [data-index="0"]').waitFor()
  await page.getByRole('button', { name: 'Table tools' }).click()
  await page.getByRole('button', { name: 'Audit history' }).click()
  await page.locator('.at-event').first().waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByLabel('Password').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(outside, [])
  assert.ok(visited.has('/api/page') && visited.has('/api/summary'))
  console.log(
    'Chrome production sign-in and search, ' +
      visited.size +
      ' same-origin paths, zero third-party requests',
  )
} finally {
  await browser?.close()
  child?.kill()
  await unlink(process.env.ATLAS_USERS_FILE).catch(() => {})
}
