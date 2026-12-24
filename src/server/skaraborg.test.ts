import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '../sources/index.js'
import { edpAddressId } from './edp'
import { handleIcs, handleSchedule, handleSearch } from './handlers'
import { SourceError } from './http'
import { clearSkaraborgCache, SKARABORG_PAGE, skaraborgFind, skaraborgPickups, skaraborgSchedule, skaraborgSearch } from './skaraborg'
import { handleV1Search, v1 } from './v1'

const unknown = new SourceError('gullspang.avfallsapp.se svarade med ett okänt format')
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
/** Påhittad nyckel, i samma form som i sidans JavaScript. */
const page = (token = 'PAHITTAD') =>
  new Response(`<script>Ae.defaults.headers.common["X-App-Identifier"]="app-1",Ae.defaults.headers.common.Authorization="Bearer ${token}";const x=1</script>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })

const row = (address: string, zip_city: string, plant_number: string) => ({ address, zip_city, plant_number, type: 'Sophämtning', addressType: 'next-pickup' })
const bin = (type: string, pickup_date: unknown = '2026-12-30') => ({ type, pickup_date, formatted: '' })

const ROWS = [
  row('Storgatan 14', 'Falköping', 'A'),
  row('Storgatan 14 A', 'Falköping', 'B'),
  row('Storgatan 14', 'Grästorp', 'C'),
  row('Storgatan 18', 'Skövde', 'D'),
  row('Storgatan 18', 'Skövde', 'E'),
  row('Storgatan 11 ,13', 'Falköping', 'F'),
  row('S:t Eriksgatan 3', 'Skara', 'G'),
  row('Torgg.18,20,Repslagareg 1,3', 'Tibro', 'H'),
]
const BINS: Record<string, unknown> = {
  A: [bin('Brännbart'), bin('Matavfall'), bin('Plast', '2026-12-29'), bin('Kartong', '2026-12-29'), bin('Färgat glas', '2026-12-28')],
  D: [bin('Brännbart', '2026-12-29')],
  E: [bin('Brännbart', '2026-12-28')],
}

/** Som källan: träffar på början av adressen, grupperade per ort, och nya plant_number i varje svar. */
function fakeSource({ rows = ROWS as unknown[], search, bins, token = () => 'PAHITTAD' }: { rows?: unknown[]; search?: unknown; bins?: unknown; token?: () => string } = {}) {
  let n = 0
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.href === SKARABORG_PAGE) return page(token())
    if (url.host === 'preview.test') return url.pathname === '/data/gator/st.json' ? json({ storgatan: ['skaraborg'] }) : new Response('', { status: 404 })
    if (new Headers(init?.headers).get('Authorization') !== `Bearer ${token()}`) return json({ message: 'Unauthenticated.' }, 401)
    if (url.pathname.endsWith('/search')) {
      if (search !== undefined) return json(search)
      const q = url.searchParams.get('address')!.toLowerCase()
      const hits = (rows as ReturnType<typeof row>[]).filter((r) => r.address.toLowerCase().startsWith(q))
      n++
      const groups: Record<string, unknown[]> = {}
      for (const r of hits) (groups[r.zip_city] ??= []).push({ ...r, plant_number: `${r.plant_number}.${n}` })
      return json(hits.length ? groups : [])
    }
    expect(init?.method).toBe('POST')
    return json(bins ?? { address: '', city: '', bins: BINS[url.searchParams.get('plant_id')!.split('.')[0]] ?? [] })
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}
const pageCalls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.filter(([u]) => String(u) === SKARABORG_PAGE).length

beforeEach(clearSkaraborgCache)

describe('nyckeln', () => {
  it('läses ur sidan en gång och skickas i varje anrop', async () => {
    const f = fakeSource()
    await skaraborgSearch('Storgatan 14', f)
    await skaraborgSearch('Storgatan 18', f)
    expect(pageCalls(f)).toBe(1)
    const headers = new Headers((f.mock.calls[1][1] as RequestInit).headers)
    expect(headers.get('X-App-Identifier')).toBe('app-1')
    expect(headers.get('User-Agent')).toContain('Sopor/')
  })

  it('läses om när källan har bytt den', async () => {
    let token = 'GAMMAL'
    const f = fakeSource({ token: () => token })
    await skaraborgSearch('Storgatan 14', f)
    token = 'NY'
    expect(await skaraborgSearch('Storgatan 14', f)).toHaveLength(3)
    expect(pageCalls(f)).toBe(2)
  })

  it('ger ett fel utan fler försök när en ny nyckel inte duger', async () => {
    const f = vi.fn(async (u: string | URL | Request) => (String(u) === SKARABORG_PAGE ? page() : json({}, 401)))
    await expect(skaraborgSearch('Storgatan 14', f as unknown as typeof fetch)).rejects.toThrow('svarade 401')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('ger ett fel när sidan saknar nyckeln', async () => {
    const f = vi.fn(async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })) as unknown as typeof fetch
    await expect(skaraborgSearch('Storgatan 14', f)).rejects.toThrow('avfallskaraborg.se svarade med ett okänt format')
  })
})

describe('skaraborgSearch', () => {
  it('söker utan orten och det som följer numret', async () => {
    const f = fakeSource()
    await skaraborgSearch('Storgatan  14A, Falköping', f)
    expect(new URL(String(f.mock.calls[1][0])).searchParams.get('address')).toBe('Storgatan 14')
  })

  it('har adress-id som aldrig får ändras (regel 3), oberoende av plant_number', async () => {
    const f = fakeSource()
    const ids = async () => (await skaraborgSearch('Storgatan 14', f)).map((a) => edpAddressId(a.building))
    expect(await ids()).toContain('storgatan-14_falköping-gcr181')
    expect(await ids()).toEqual(await ids())
  })

  it('slår ihop hämtställen med samma gata och ort', async () => {
    const hits = await skaraborgSearch('Storgatan 18', fakeSource())
    expect(hits).toHaveLength(1)
    expect(hits[0].plantNumbers).toHaveLength(2)
  })

  it('ger en tom lista utan träffar, men ett fel vid okänd form', async () => {
    expect(await skaraborgSearch('Finnsinte 1', fakeSource())).toEqual([])
    for (const search of ['x', null, { a: 1 }, { Skara: [{ x: 1 }] }]) await expect(skaraborgSearch('Storgatan', fakeSource({ search }))).rejects.toEqual(unknown)
  })
})

describe('skaraborgFind', () => {
  it('hittar alla adresser från deras id, också med skiljetecken', async () => {
    for (const r of ROWS) {
      const [hit] = (await skaraborgSearch(r.address.slice(0, 5), fakeSource())).filter((a) => a.building.raw === r.address && a.building.locality === r.zip_city)
      const id = edpAddressId(hit.building)
      expect((await skaraborgFind(id, fakeSource()))?.building, id).toEqual(hit.building)
    }
  })

  it('ger null för en annan ort eller ett okänt id', async () => {
    expect(await skaraborgFind('storgatan-14_skara-gcr181', fakeSource())).toBeNull()
    expect(await skaraborgFind('x', fakeSource())).toBeNull()
  })
})

describe('schemat', () => {
  const pickups = async (street: string, f = fakeSource()) => skaraborgPickups((await skaraborgSearch(street, f))[0], f)

  it('har källans datum från i dag, en händelse per dag', async () => {
    const p = await pickups('Storgatan 14')
    expect(skaraborgSchedule(p, '2026-12-24').events).toEqual([
      { date: '2026-12-28', fractions: ['glas'], estimated: false },
      { date: '2026-12-29', fractions: ['papper', 'plast'], estimated: false },
      { date: '2026-12-30', fractions: ['rest', 'mat'], estimated: false },
    ])
    expect(skaraborgSchedule(p, '2026-12-30').events).toHaveLength(1)
  })

  it('visar alla hämtställens tömningar, med en varning när de skiljer sig', async () => {
    const { events } = skaraborgSchedule(await pickups('Storgatan 18'), '2026-12-24')
    expect(events.map((e) => e.date)).toEqual(['2026-12-28', '2026-12-29'])
    for (const e of events) expect(e.warning).toContain('flera hämtställen')
  })

  it('varnar inte när hämtställena är lika, också i olika ordning', () => {
    const a = { type: 'Brännbart', date: '2027-01-04' }
    const b = { type: 'Matavfall', date: '2027-01-04' }
    expect(skaraborgSchedule([[a, b], [b, a]], '2026-12-24').events).toEqual([{ date: '2027-01-04', fractions: ['rest', 'mat'], estimated: false }])
  })

  it('hoppar över kärl utan datum och ger ett fel vid okänd form', async () => {
    expect(await pickups('Storgatan 14', fakeSource({ bins: { bins: [bin('Plast', null)] } }))).toEqual([[{ type: 'Plast' }]])
    for (const bins of [{}, { bins: [{ pickup_date: '2026-12-30' }] }, { bins: [bin('Plast', '30 december')] }]) {
      await expect(pickups('Storgatan 14', fakeSource({ bins }))).rejects.toEqual(unknown)
    }
  })
})

describe('Skaraborg i API:t', () => {
  const source: Source = {
    id: 'skaraborg',
    name: 'Avfall & Återvinning Skaraborg',
    url: 'https://avfallskaraborg.se',
    kommuner: [{ code: '1499', name: 'Falköpings kommun' }, { code: '1444', name: 'Grästorps kommun' }],
    config: { system: 'skaraborg' },
  }
  const opts = () => ({ fetchFn: fakeSource(), sources: [source], timeoutMs: 50, now: new Date('2026-12-24T10:00:00Z'), places: { skaraborg: { falköping: 'Falköpings kommun', grästorp: 'Grästorps kommun' } } })
  const url = (p: string) => new URL(`https://preview.test${p}`)
  const id = 'storgatan-14_falköping-gcr181'

  it('söker och filtrerar på orten, utan att visa källans värden', async () => {
    const body = await (await handleSearch(url('/api/sok?q=Storgatan 14, Falköping&sources=skaraborg'), opts())).json()
    expect(body.addresses.map((a: { street: string }) => a.street)).toEqual(['Storgatan 14', 'Storgatan 14 A'])
    expect(body.addresses[0]).toEqual({ id, street: 'Storgatan 14', locality: 'Falköping', sourceId: 'skaraborg', kommun: 'Falköpings kommun' })
  })

  it('hämtar schemat', async () => {
    const res = await handleSchedule(url(`/api/schema?source=skaraborg&id=${encodeURIComponent(id)}`), opts())
    expect(res.status).toBe(200)
    expect((await res.json()).address).toMatchObject({ id, kommun: 'Falköpings kommun' })
  })

  it('ger kalenderprenumerationen 502 när adressen inte hittas', async () => {
    const res = await handleIcs(url(`/api/ics?source=skaraborg&file=${encodeURIComponent('finnsinte-1_skara-abc')}.ics`), opts())
    expect(res.status).toBe(502)
  })

  it('finns i API v1', async () => {
    const res = await v1(handleV1Search)(new Request(`https://preview.test/api/v1/sok?q=${encodeURIComponent('Storgatan 14 Falköping')}`), opts())
    expect((await res.json()).addresses).toContainEqual(expect.objectContaining({ id }))
  })
})
