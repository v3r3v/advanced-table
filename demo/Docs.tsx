import React, { useState } from 'react'
import { ArrowUpRight, Check, Copy, Database, Layers, ListTree, Sheet } from 'lucide-react'

const local = `import { AdvancedTable, memorySource, type Field } from '@v3r3v/advanced-table'
import '@v3r3v/advanced-table/style.css'

type Item = { id: number; revision: number; item: string; units: number }

const fields: Field<Item>[] = [
  { key: 'item', label: 'Product', editable: true },
  { key: 'units', label: 'Units', type: 'number', editable: true,
    validate: n => Number.isInteger(n) && +n >= 0 ? undefined : 'Enter whole units' },
]

const inventory = memorySource<Item>([
  { id: 1, revision: 0, item: 'Task chair', units: 4 },
  { id: 2, revision: 0, item: 'Desk lamp', units: 7 },
], { sum: ['units'] })

export function Inventory() {
  return <AdvancedTable label="Stock" columns={fields} source={inventory}
    storageKey="stock-v1" />
}`
const snippets = {
  'Local rows': local,
  'HTTP API': `import { httpSource, type Source } from '@v3r3v/advanced-table'

// Replace inventory in the local example with this adapter.
const inventory = httpSource<Item>('/api', {
  splitReads: true, distinct: true, exportSelection: true,
})

// Expose just query for a read-only table.
const report: Source<Item> = { query: inventory.query }`,
  'Custom columns': `const fields: Field<Item>[] = [
  { key: 'item', label: 'Product', section: 'Catalog',
    width: 220, groupable: true, render: row => <strong>{row.item}</strong> },
  { key: 'units', label: 'Stock', section: 'Inventory',
    align: 'right', type: 'number', editable: true,
    format: value => Number(value).toLocaleString(),
    validate: value => +value < 0 ? 'Stock cannot be negative' : undefined },
]`,
  Theme: `/* Load after the package stylesheet. */
.atlas {
  --at-height: 620px;
  --at-accent: #3153b7;
  --at-highlight: #edf3ff;
  --at-line: #d5dce7;
  --at-radius: 6px;
}
[data-theme="dark"] .atlas {
  --at-bg: #111827;
  --at-fg: #f8fafc;
  --at-muted: #aab7ce;
  --at-line: #36415a;
  --at-soft: #233049;
  --at-accent: #9cbcff;
  --at-highlight: #263957;
}`,
}
const examples = [
  {
    id: 'scroll',
    icon: Database,
    name: 'Virtual scroll',
    text: 'Browse a million orders in SQL Server.',
  },
  { id: 'sheet', icon: Sheet, name: 'Spreadsheet', text: 'Paste cells and undo edits in a local copy.' },
  { id: 'groups', icon: Layers, name: 'Grouped rows', text: 'Move orders between status groups.' },
  { id: 'tree', icon: ListTree, name: 'Tree rows', text: 'Expand an order to reveal its items.' },
]
export function Docs() {
  const [tab, set] = useState<keyof typeof snippets>('Local rows')
  const [message, report] = useState('Copy')
  const code = snippets[tab]
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      report('Copied')
    } catch {
      report('Select text to copy')
    }
  }
  return (
    <article className="docs">
      <h1>Advanced Table</h1>
      <p>Start with a working example, then connect your own data source.</p>
      <div className="doc-examples">
        {examples.map(({ icon: Icon, name, text, id }) => (
          <a href={'#' + id} key={id}>
            <Icon size={19} />
            <strong>{name}</strong>
            <ArrowUpRight size={15} />
            <span>{text}</span>
          </a>
        ))}
      </div>
      <section>
        <h2>Add a table to a React app</h2>
        <p>
          Install the library from the <strong>repository</strong>. Import its stylesheet once and keep
          the source stable across renders. Each row needs a unique ID and a numeric revision.
        </p>
        <div className="doc-tabs">
          {(Object.keys(snippets) as (keyof typeof snippets)[]).map((key) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => {
                set(key)
                report('Copy')
              }}
            >
              {key}
            </button>
          ))}
        </div>
        <div className="doc-code">
          <button onClick={copy}>
            {message === 'Copied' ? <Check size={14} /> : <Copy size={14} />}
            {message}
          </button>
          <pre>
            <code>{code}</code>
          </pre>
        </div>
      </section>
      <section>
        <h2>Working with larger datasets</h2>
        <p>
          Choose <b>Display → Virtual scroll</b> to fetch 200 rows at a time. Use the footer to jump
          between 100,000-row sections. Pages and Spreadsheet let you group, expand and reorder rows.
        </p>
        <p>
          Rows load first while SQL Server calculates totals. Search by order ID, use a prefix such as{' '}
          <code>Pine*</code> or enter ordinary text for substring matches. Group counts cover all
          matches. Choose <b>View group</b> to page through a single group. Use{' '}
          <b>Export → All matching rows</b> to stream the visible columns for every match.
        </p>
      </section>
      <section>
        <h2>Editing and analysis</h2>
        <p>
          Right-click a column header for <b>Filter by values</b>, auto-fit and pinning. Use{' '}
          <b>Table tools → Conditional formatting</b> to color matching cells. Save the rules with your
          view using the plus button above the search field.
        </p>
        <p>
          Extend a range with Shift and the arrow keys to see selection statistics. Drag its green corner
          to repeat values or press <kbd>Ctrl</kbd> + <kbd>D</kbd> to fill down from the first row.
        </p>
        <p>
          Double-click a cell or press <kbd>F2</kbd>. Press <kbd>Enter</kbd> to commit or <kbd>Esc</kbd>{' '}
          to cancel. Drag across cells to copy, or paste up to 500 tab-separated rows into editable
          columns on a loaded page. Undo and redo apply to cell edits. A row move clears this history.
        </p>
        <p>
          Shift-click headers for multi-column sorting. Clear the sort to restore manual ordering. Drag a
          row by its grip or click the grip to choose a destination. SQL changes persist. Local examples
          reset when you leave the dataset.
        </p>
      </section>
      <section>
        <h2>Data source reference</h2>
        <p>
          Implement only the methods your app supports. The HTTP adapter uses the same origin for data,
          edits and optional workspace features.
        </p>
        <dl>
          {[
            [
              'POST /query',
              'Send offset, limit, search, filters, logic, sort and optional group or scope. Return rows, total, totals and any groups. Forward the abort signal to your fetch call.',
            ],
            [
              'POST /page and /summary',
              'Enable splitReads to render rows before totals. Return a cursor for sequential pages when available.',
            ],
            [
              'POST /values',
              'Enable distinct to search a column across filtered rows. Return values and a more flag.',
            ],
            [
              'POST /edit',
              'Send a changes array of ID, revision and patch objects. Validate and save the batch in one transaction. Return IDs and new revisions, or HTTP 409 for a stale row.',
            ],
            [
              'POST /move',
              'Send id, target, revision and an optional group. A null target changes group membership without changing the row position.',
            ],
            [
              'POST /export',
              'Submit a form with query as JSON, including the desired column keys. Return a CSV attachment for the full filtered set.',
            ],
          ].map(([name, text]) => (
            <div key={name}>
              <dt>
                <code>{name}</code>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>
          This playground uses synthetic data and Windows authentication to SQL Server. The self-hosted
          server adds sign-in, roles, regional access, team views and audit history. Follow the
          self-hosting guide in the repository before deployment.
        </p>
      </section>
    </article>
  )
}
