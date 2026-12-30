import React, { useState, useMemo, useEffect } from 'react'
import { AdvancedTable, type View } from '../src/index'
import { columns, views, remote, example, money, type Order } from './orders'
import { BookOpen, Table2, Moon, Sun, Database, ChevronDown, ArrowUpRight } from 'lucide-react'
import { Docs } from './Docs'
import './app.css'
import '../src/theme.css'

const examples = ['SQL Server', 'Local rows', 'Grouped rows', 'Tree rows']
function Details({ row: r }: { row: Order }) {
  return (
    <div className="detail">
      {columns.map((c) => (
        <div key={c.key}>
          <small>{c.label}</small>
          {c.format?.(r[c.key] as number) ?? String(r[c.key] || '—')}
        </div>
      ))}
    </div>
  )
}
const samples: Record<string, { id: number; view: View }> = {
  scroll: { id: 0, view: { ...views[0], name: 'Virtual scroll', mode: 'Virtual scroll' } },
  sheet: {
    id: 1,
    view: { ...views[0], name: 'Spreadsheet', mode: 'Spreadsheet', style: 'Dense', bands: true },
  },
  groups: { id: 2, view: { ...views[0], name: 'By status', group: 'status' } },
  tree: { id: 3, view: { name: 'Order tree', hidden: ['notes', 'owner'] } },
}
export default function App() {
  const [route, page] = useState(location.hash.slice(1))
  const docs = route === 'docs'
  const sample = Object.hasOwn(samples, route) ? samples[route] : undefined
  const [theme, toggle] = useState(localStorage.getItem('atlas-theme') || 'light')
  const [choice, select] = useState(0)
  const id = sample?.id ?? choice
  const source = useMemo(() => (id === 0 ? remote : example(id === 3)), [id])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('atlas-theme', theme)
  }, [theme])
  useEffect(() => {
    function show() {
      page(location.hash.slice(1))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', show)
    return () => window.removeEventListener('hashchange', show)
  }, [])
  return (
    <>
      <nav aria-label="Main">
        <div className="brand">
          <img src="/mark.svg" alt="" />
          Atlas<span>Advanced Table</span>
        </div>
        <div className="topnav">
          <button className={!docs ? 'on' : ''} onClick={() => (location.hash = 'playground')}>
            <Table2 size={16} />
            Playground
          </button>
          <button className={docs ? 'on' : ''} onClick={() => (location.hash = 'docs')}>
            <BookOpen size={16} />
            Docs
          </button>
        </div>
        <div className="links">
          <button
            className="icon"
            title="Toggle theme"
            aria-label="Toggle theme"
            onClick={() => toggle(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <a
            href="https://github.com/v3r3v/advanced-table"
            aria-label="GitHub repository"
            target="_blank"
            rel="noreferrer"
          >
            <span>GitHub</span>
            <ArrowUpRight size={15} />
          </a>
        </div>
      </nav>
      <main>
        {docs ? (
          <Docs />
        ) : (
          <>
            <header className="page-title">
              <div>
                <h1>Order ledger</h1>
                <span className="backend">{id === 0 ? 'SQL Server' : 'In memory'} · Sample data</span>
              </div>
              <label className="picker">
                <Database size={16} />
                {examples[id]}
                <ChevronDown size={14} />
                <select
                  aria-label="Data example"
                  value={id}
                  onChange={(e) => {
                    select(+e.target.value)
                    location.hash = 'playground'
                  }}
                >
                  {examples.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </header>
            <AdvancedTable<Order>
              key={sample ? route : id}
              label="Orders"
              storageKey={sample ? undefined : 'atlas-playground-' + id}
              columns={columns}
              views={
                sample
                  ? id === 3
                    ? [sample.view]
                    : [sample.view, ...views]
                  : id === 2
                    ? [{ name: 'By status', group: 'status', limit: 100 }, ...views]
                    : id === 3
                      ? [{ name: 'Order tree', hidden: ['notes', 'owner'] }]
                      : views
              }
              source={source}
              childrenOf={id === 3 ? (r) => r.lines : undefined}
              detail={id !== 3 ? (r) => <Details row={r} /> : undefined}
              summarizeSelection={(rows) => money(rows.reduce((n, r) => n + r.amount, 0))}
            />
          </>
        )}
      </main>
    </>
  )
}
