import { useEffect, useRef, useState } from 'react'
import type { RecordBase, Source, Result, Query } from './types.js'

// Hold only the current window and a few recently visited blocks.
// A new query gets a fresh cache, even when an adapter ignores cancellation.
export function useWindow<T extends RecordBase>(
  source: Source<T>,
  base: Query,
  version: number,
  start: number,
  end: number,
  onQuery?: (q: Query) => void,
) {
  const [info, setInfo] = useState<Result<T>>()
  const [error, fail] = useState('')
  const [loading, load] = useState(true)
  const [, redraw] = useState(0)
  const store = useRef(new Map<number, T[]>())
  const pending = useRef(new Map<number, AbortController>())
  const callback = useRef(onQuery)
  callback.current = onQuery
  const first = Math.floor(start / base.limit),
    last = Math.floor(end / base.limit)
  useEffect(() => {
    const cache = (store.current = new Map<number, T[]>())
    const running = (pending.current = new Map<number, AbortController>())
    fail('')
    load(true)
    return () => {
      running.forEach((c) => c.abort())
      running.clear()
      cache.clear()
    }
  }, [source, base, version])
  useEffect(() => {
    const cache = store.current,
      running = pending.current
    for (const [page, c] of running)
      if (page < first || page > last) {
        c.abort()
        running.delete(page)
      }
    for (let page = first; page <= last; page++) {
      if (cache.has(page) || running.has(page)) continue
      const controller = new AbortController()
      const signal = controller.signal
      const q = { ...base, offset: base.offset + page * base.limit }
      running.set(page, controller)
      load(true)
      fail('')
      callback.current?.(q)
      Promise.resolve()
        .then(() => source.query(q, signal))
        .then((response) => {
          if (signal.aborted) return
          cache.set(page, response.rows)
          if (cache.size > 6) {
            const stale = [...cache.keys()].find((i) => i < first || i > last)
            if (stale !== undefined) cache.delete(stale)
          }
          setInfo(response)
        })
        .catch((err) => {
          if (!signal.aborted) fail(err.message || 'Could not load rows')
        })
        .finally(() => {
          if (!signal.aborted) {
            running.delete(page)
            load(running.size > 0)
            redraw((x) => x + 1)
          }
        })
    }
    load(running.size > 0)
  }, [source, base, version, first, last])
  const row = (i: number) => store.current.get(Math.floor(i / base.limit))?.[i % base.limit]
  return { info, row, error, loading }
}
