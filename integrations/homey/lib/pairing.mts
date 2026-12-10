// Adressökningen i parningen: ett fält, "gata husnummer" och gärna ", ort".
// Orten filtreras här och inte i API:t, eftersom källorna tolkar ort i frågan olika.

import type { SoporAddress, SoporClient, SoporSearch, SoporSearchHit, SoporSources } from './api.mjs'

/** Fler träffar än så visas som en lista med orter att välja bland först. */
export const MAX_LIST = 12

export type SearchResult = 'found' | 'places' | 'areas' | 'failed' | 'none'

export interface Place {
  /** "<ort>|<kommun>" */
  key: string
  label: string
  count: number
}

export function parseQuery(input: string): { q: string; place: string } {
  const [q, ...rest] = input.split(',')
  return { q: q.trim(), place: rest.join(',').trim() }
}

const words = (s: string) => s.toLocaleLowerCase('sv').split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Varje ord i `place` ska vara början på ett ord i ortens eller kommunens namn. */
function inPlace(hit: SoporSearchHit, place: string): boolean {
  const haystack = words(`${hit.locality} ${hit.kommun}`)
  return words(place).every((w) => haystack.some((h) => h.startsWith(w)))
}

export function searchOutcome(search: SoporSearch, place: string): { result: SearchResult; hits: SoporSearchHit[] } {
  const hits = place ? search.addresses.filter((hit) => inPlace(hit, place)) : search.addresses
  if (hits.length > MAX_LIST) return { result: 'places', hits }
  if (hits.length) return { result: 'found', hits }
  return { result: search.failed.length ? 'failed' : 'none', hits }
}

/**
 * Sökningen, och utan träff på en namngiven ort kommunens områden. Användaren väljer område själv.
 * Utan ort frågas inte: samma gatunamn finns i många kommuner.
 */
export async function findHits(client: Pick<SoporClient, 'search' | 'areas'>, q: string, place: string) {
  const outcome = searchOutcome(await client.search(q), place)
  if (outcome.hits.length || !place) return outcome
  const areas = await client.areas(place).catch(() => null)
  return areas?.addresses.length ? { result: 'areas' as const, hits: areas.addresses } : outcome
}

/** Källornas varningar om områdesval, varje text en gång. */
export const notices = (hits: SoporSearchHit[]): string[] => [...new Set(hits.flatMap((hit) => hit.notice ?? []))]

/** Länkarna till områdessidorna, en per kommun. */
export function areaLinks(hits: SoporSearchHit[]): { kommun: string; url: string }[] {
  const byUrl = new Map(hits.flatMap((hit) => (hit.areasUrl ? [[hit.areasUrl, hit.kommun] as const] : [])))
  return [...byUrl].map(([url, kommun]) => ({ kommun, url }))
}

export const placeKey = (hit: SoporSearchHit) => `${hit.locality}|${hit.kommun}`

/** Orterna bland träffarna, flest träffar först. */
export function places(hits: SoporSearchHit[]): Place[] {
  const byKey = new Map<string, Place>()
  for (const hit of hits) {
    const key = placeKey(hit)
    const place = byKey.get(key) ?? { key, label: hit.locality ? `${hit.locality}, ${hit.kommun}` : hit.kommun, count: 0 }
    place.count++
    byKey.set(key, place)
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'sv'))
}

/** Kommunerna som Sopor har, en gång var och utan ordet "kommun". */
export function kommunNames({ sources }: SoporSources): string[] {
  const byCode = new Map(sources.flatMap((s) => s.kommuner).map((k) => [k.code, k.name.replace(/\s+kommun$/i, '')]))
  return [...byCode.values()].sort((a, b) => a.localeCompare(b, 'sv'))
}

/** Om orten användaren skrev är en av kommunerna. Avgör vad "ingen adress hittades" ska säga. */
export function placeCovered(names: string[], place: string): boolean {
  const wanted = words(place)
  return names.some((name) => {
    const haystack = words(name)
    return wanted.every((w) => haystack.some((h) => h.startsWith(w)))
  })
}


/** Enhetens standardnamn: "Storgatan 2, Uppsala", med områdets dag och nummer efter ett tankstreck. */
export function deviceName(hit: Pick<SoporAddress, 'street' | 'locality' | 'kommun' | 'detail'>): string {
  return `${hit.street}, ${hit.locality || hit.kommun}${hit.detail ? ` – ${hit.detail}` : ''}`
}
