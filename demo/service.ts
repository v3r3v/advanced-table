import { httpSource, type Source } from '../src'
import type { Order } from './orders'
type User = {
  name: string
  role: string
  read: string[]
  write: string[]
  export: boolean
  move: boolean
  share: boolean
  audit: boolean
  windows?: boolean
  region?: string
}
export type Session = { user: User; playground: boolean }
export async function post<T>(path: string, body: unknown = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    mode: 'same-origin',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) {
    if (response.status === 401 && path !== 'login') window.dispatchEvent(new Event('atlas-expired'))
    throw Object.assign(Error(data.error || 'Request failed'), { status: response.status })
  }
  return data
}
export function service(user: User): Source<Order> {
  const source = httpSource<Order>('/api', {
    splitReads: true,
    distinct: true,
    exportSelection: true,
    allowExport: user.export,
    allowEdit: !!user.write.length,
    allowMove: user.move,
    workspace: { share: user.share, audit: user.audit },
    onUnauthorized: () => window.dispatchEvent(new Event('atlas-expired')),
  })
  source.recalculate = (r) =>
    'amount' in r ? { ...r, amount: Number((r.quantity * r.price).toFixed(2)) } : r
  return source
}
