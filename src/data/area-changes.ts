// Ändringsfilen data/<källa>/omradesandringar.json: källans omläggningar av områdena, för alla år.
// Spec: docs/specs/2026-12-09-andrade-omraden.md

import { isValidDate } from '@/domain/dates'
import { DataError } from './static-format'

/** En ort som flyttar mellan två områden som båda finns kvar. */
export interface AreaMove {
  place: string
  from: string
  to: string
}

/** Ett område som läggs ner, delas eller slås ihop, med de nya områdena. */
export interface AreaRetirement {
  id: string
  replacedBy: string[]
}

export interface AreaChange {
  /** Unikt inom källan och återanvänds aldrig, eftersom det ingår i meddelandenas id. */
  id: string
  /** Dagen ändringen börjar gälla. */
  date: string
  /** Dagen besöket börjar se ändringen. */
  publishedOn: string
  moved: AreaMove[]
  retired: AreaRetirement[]
}

export interface AreaChangesFile {
  changes: AreaChange[]
}

const ID = /^[a-z0-9-]+$/

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

export function parseAreaChangesFile(json: unknown, file: string): AreaChangesFile {
  const fail = (message: string): never => {
    throw new DataError(`${file}: ${message}`)
  }
  const data = json as AreaChangesFile
  if (typeof data !== 'object' || data === null || !Array.isArray(data.changes)) fail('"changes" saknas')

  const ids = new Set<string>()
  const retired = new Set<string>()
  for (const [i, c] of data.changes.entries()) {
    const who = typeof c?.id === 'string' ? `ändringen "${c.id}"` : `ändring nr ${i + 1}`
    if (typeof c?.id !== 'string' || !ID.test(c.id)) fail(`${who}: "id" får bara ha gemener, siffror och bindestreck`)
    if (ids.has(c.id)) fail(`dubblett av ändringens id "${c.id}"`)
    ids.add(c.id)
    for (const key of ['date', 'publishedOn'] as const) {
      if (typeof c[key] !== 'string' || !isValidDate(c[key])) fail(`${who}: "${key}" saknas eller är inget giltigt datum`)
    }
    if (c.publishedOn > c.date) fail(`${who}: publishedOn (${c.publishedOn}) ligger efter date (${c.date})`)
    if (!Array.isArray(c.moved) || !Array.isArray(c.retired)) fail(`${who}: "moved" och "retired" ska vara listor`)

    const retiredHere = new Set<string>()
    for (const r of c.retired) {
      if (!text(r?.id)) fail(`${who}: ett nedlagt område saknar "id"`)
      if (retired.has(r.id)) fail(`${who}: "${r.id}" läggs ner två gånger`)
      retired.add(r.id)
      retiredHere.add(r.id)
      if (!Array.isArray(r.replacedBy) || r.replacedBy.length === 0 || !r.replacedBy.every(text) || r.replacedBy.includes(r.id)) {
        fail(`${who}: "${r.id}" ska ha minst en efterföljare i "replacedBy", och inte sig själv`)
      }
    }
    for (const m of c.moved) {
      if (!text(m?.place)) fail(`${who}: en flytt saknar "place"`)
      if (!text(m.from) || !text(m.to)) fail(`${who}: "${m.place}" saknar "from" eller "to"`)
      if (m.from === m.to) fail(`${who}: "${m.place}" flyttar till samma område`)
      for (const area of [m.from, m.to]) {
        if (retiredHere.has(area)) fail(`${who}: "${area}" läggs ner och kan inte ha flyttade orter`)
      }
    }
  }
  return data
}
