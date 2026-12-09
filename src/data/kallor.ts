// Källsidan (/kallor): varje källas webbplats och kommunerna den täcker.
// Räknas fram ur kommunsidorna, så att den alltid visar samma källor som de.

import type { KommunPage } from './kommun-pages'

export interface Kalla {
  name: string
  url: string
  kommuner: { name: string; slug: string }[]
}

/** En källa per namn och webbplats, i bokstavsordning. Samma bolag kan ha flera namn på samma webbplats, som VIVAB Varberg och VIVAB Falkenberg. */
export function buildKallor(pages: KommunPage[]): Kalla[] {
  const byKey = new Map<string, Kalla>()
  for (const page of pages) {
    for (const { name, url } of page.sources) {
      const key = `${name}\n${url}`
      const kalla = byKey.get(key) ?? { name, url, kommuner: [] }
      kalla.kommuner.push({ name: page.name, slug: page.slug })
      byKey.set(key, kalla)
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv'))
}
