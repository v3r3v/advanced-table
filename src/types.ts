import type { ReactNode } from 'react'
export type Value = string | number
export interface RecordBase {
  id: string | number
  revision: number
}
export type Filter = {
  field: string
  op: 'contains' | 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'starts'
  value: string
}
export interface Query {
  offset: number
  limit: number
  search: string
  filters: Filter[]
  logic: 'and' | 'or'
  sort: { id: string; desc: boolean }[]
  group?: string
  scope?: { field: string; value: string }
}
export type Totals = Record<string, number | string>
export type Group = { key: string; count: number; totals: Totals }
export interface Result<T> {
  rows: T[]
  total: number
  groups?: Group[]
  totals?: Totals
  ms?: number
  engine?: string
}
export interface Change {
  id: RecordBase['id']
  revision: number
  patch: Record<string, Value>
}
export interface Source<T extends RecordBase> {
  query: (request: Query, signal: AbortSignal) => Promise<Result<T>>
  update?: (changes: Change[]) => Promise<RecordBase[]>
  exportAll?: (query: Query, fields: string[]) => void | Promise<void>
  move?: (
    id: T['id'],
    target: T['id'] | null,
    group?: { field: string; value: string },
    revision?: number,
  ) => Promise<void>
}
export interface Field<T> {
  key: Extract<keyof T, string>
  label: string
  type?: 'text' | 'number' | 'date' | 'select'
  options?: readonly string[]
  width?: number
  editable?: boolean
  groupable?: boolean
  section?: string
  align?: 'left' | 'right'
  render?: (row: T) => ReactNode
  format?: (value: Value) => string
  validate?: (value: Value, row: T) => string | undefined
}
export type Style = 'Default' | 'Dense' | 'Striped' | 'Bordered' | 'Borderless' | 'Card'
export type Mode = 'Pages' | 'Virtual scroll' | 'Spreadsheet'
export type View = {
  name: string
  filters?: Filter[]
  sort?: Query['sort']
  group?: string
  mode?: Mode
  style?: Style
  hidden?: string[]
  pinned?: { left: string[]; right: string[] }
  limit?: number
  search?: string
  logic?: Query['logic']
  order?: string[]
  sizes?: Record<string, number>
  bands?: boolean
  totals?: boolean
}
export interface TableProps<T extends RecordBase> {
  label: string
  source: Source<T>
  columns: Field<T>[]
  storageKey?: string
  views?: View[]
  childrenOf?: (row: T) => T[] | undefined
  detail?: (row: T) => ReactNode
  summarizeSelection?: (rows: T[]) => ReactNode
  selectionActions?: (rows: T[], clear: () => void) => ReactNode
  onQuery?: (q: Query) => void
}
