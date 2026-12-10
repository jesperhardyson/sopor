// Ändrade områden: texterna som bygget gör av källans ändringsfil.
// Spec: docs/specs/2026-12-09-andrade-omraden.md

import { addDays, formatFull, formatLong } from './dates.js'
import { messagesOn, type SourceMessage } from './messages.js'
import type { Area } from './types.js'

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
  /** Dagen besökarna börjar se ändringen. */
  publishedOn: string
  moved: AreaMove[]
  retired: AreaRetirement[]
}

/** Ett områdes namn i löptext: "område 3", eller namnet när området saknar nummer. */
export type AreaName = (id: string) => string

/** Prefixet för genererade meddelanden. Källans egna meddelanden får inte börja så. */
export const AREA_MESSAGE_PREFIX = 'omrade-'

const MOVED_DAYS = 90
const RETIRED_DAYS = 365
const MAX_TEXT = 400
const MORE = 'Se alla områden på områdessidan.'

/** "a", "a och b", "a, b och c" */
export function swedishList(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} och ${items.at(-1)}`
}

/** Orterna grupperade på grannområde, i den ordning de står i filen. */
function groupBy(moves: AreaMove[], key: 'from' | 'to'): [string, string[]][] {
  const groups = new Map<string, string[]>()
  for (const m of moves) groups.set(m[key], [...(groups.get(m[key]) ?? []), m.place])
  return [...groups.entries()]
}

export function movedMessage(change: AreaChange, areaId: string, nameOf: AreaName): SourceMessage | null {
  const out = groupBy(change.moved.filter((m) => m.from === areaId), 'to')
  const incoming = groupBy(change.moved.filter((m) => m.to === areaId), 'from')
  if (out.length === 0 && incoming.length === 0) return null

  const compose = (limit: number) => {
    const places = (list: string[]) => (list.length > limit ? `${list.slice(0, limit).join(', ')} med flera` : swedishList(list))
    const start = `Från ${formatFull(change.date)}`
    const outText = swedishList(out.map(([to, list]) => `${places(list)} till ${nameOf(to)}`))
    // Huvudsatsen har omvänd ordföljd när meningen börjar med datumet ("Från … har Baggbo flyttat hit").
    const inText = (inverted: boolean) =>
      swedishList(
        incoming.map(([from, list], i) =>
          i > 0 ? `${places(list)} från ${nameOf(from)}` : inverted ? `har ${places(list)} flyttat hit från ${nameOf(from)}` : `${places(list)} har flyttat hit från ${nameOf(from)}`,
        ),
      )
    const body = out.length ? `${start} hör ${outText}.${incoming.length ? ` ${inText(false)}.` : ''}` : `${start} ${inText(true)}.`
    return `${body} Bor du på någon av orterna, välj område igen.`
  }

  const longest = Math.max(...[...out, ...incoming].map(([, list]) => list.length))
  let text = compose(longest)
  for (let limit = longest - 1; text.length > MAX_TEXT && limit >= 1; limit--) text = `${compose(limit)} ${MORE}`

  return {
    id: `${AREA_MESSAGE_PREFIX}${change.id}-${areaId}`,
    title: 'Orter har flyttat till eller från området',
    text,
    validFrom: change.publishedOn,
    validTo: addDays(change.date, MOVED_DAYS),
  }
}

export function retiredMessage(change: AreaChange, retirement: AreaRetirement, nameOf: AreaName): SourceMessage {
  const start = `Från ${formatFull(change.date)}`
  const [only, ...rest] = retirement.replacedBy
  const text = rest.length
    ? `${start} delas ${nameOf(retirement.id)} i ${swedishList(retirement.replacedBy.map(nameOf))}. Välj ditt nya område.`
    : `${start} ersätts ${nameOf(retirement.id)} av ${nameOf(only)}. Välj område igen.`
  return {
    id: `${AREA_MESSAGE_PREFIX}${change.id}-${retirement.id}`,
    title: 'Välj nytt område',
    text,
    validFrom: change.publishedOn,
    validTo: addDays(change.date, RETIRED_DAYS),
  }
}

/** "område 7", eller områdets namn när det saknar nummer. Så skrivs grannområden i texterna. */
export function areaName(area: Area): string {
  return area.label ? area.label[0].toLowerCase() + area.label.slice(1) : area.name
}

/** Raden under hämtdagen i områdeslistan, när området ändras. */
export function areaNote(area: Area, all: Area[], today: string): string | undefined {
  const day = (date: string) => `${formatLong(date).day} ${formatLong(date).month}`
  const { retired } = area
  if (retired) {
    if (today < retired.publishedOn || today >= retired.on) return undefined
    const names = retired.replacedBy.flatMap((id) => all.filter((a) => a.id === id).map(areaName))
    return `Läggs ner ${day(retired.on)}, se ${swedishList(names)}`
  }
  const moved = messagesOn(area.messages, today).some((m) => m.id.startsWith(AREA_MESSAGE_PREFIX))
  return area.movedOn && moved ? `Orter har flyttat in eller ut från ${day(area.movedOn)}` : undefined
}
