import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Source } from '@/sources'
import { CACHE_PARTIAL, handleIcs, handleSchedule, handleSearch, readId, searchCandidates } from './handlers'

const dir = path.resolve(import.meta.dirname, '__fixtures__')
const fixture = (name: string) => readFileSync(path.join(dir, name), 'utf8')

const edp = (id: string, host: string, kommun: string): Source => ({
  id,
  name: `${id} AB`,
  url: `https://${host}`,
  kommuner: [{ code: '0000', name: kommun }],
  config: { system: 'edp', baseUrl: `https://${host}/FutureWeb` },
})

const SOURCES: Source[] = [
  edp('uppsala', 'uppsala.test', 'Uppsala kommun'),
  edp('vafab', 'vafab.test', 'Västerås kommun'),
  edp('trog', 'trog.test', 'Trög kommun'),
  { ...edp('avesta', 'avesta.test', 'Avesta kommun'), config: { system: 'static' } },
]

const json = (body: string) => new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } })

/** Söker man på Nygatan svarar Uppsala med en kort lista, alltså fullständigt. */
const nygatan = '{"Succeeded":true,"Buildings":["Nygatan 1, Uppsala (77)"]}'

/** Uppsala svarar, Vafab svarar med HTML, Trög svarar aldrig. */
const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input))
  if (url.host === 'uppsala.test') {
    if (!url.pathname.endsWith('SearchAdress')) return json(fixture('uppsala-schedule.json'))
    return json(/nygatan/i.test(String(init?.body)) ? nygatan : fixture('uppsala-search.json'))
  }
  if (url.host === 'vafab.test') return new Response('<html/>', { headers: { 'Content-Type': 'text/html' } })
  return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timeout'))))
}) as unknown as typeof fetch

const opts = { fetchFn, sources: SOURCES, timeoutMs: 50, now: new Date('2026-10-30T10:00:00Z') }

describe('handleSearch', () => {
  it('frågar bara angivna EDP-källor och redovisar de som inte svarar', async () => {
    const res = await handleSearch(new URL('https://x/api/sok?q=Storgatan&sources=uppsala,vafab,trog,avesta'), opts)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.addresses).toHaveLength(10)
    expect(body.addresses[0]).toEqual({
      id: 'storgatan-2_uppsala-4004688',
      street: 'Storgatan 2',
      locality: 'Uppsala',
      sourceId: 'uppsala',
      kommun: 'Uppsala kommun',
    })
    expect(body.failed).toEqual(['vafab', 'trog'])
    // Delsvar cachas bara kort, så att en källa som kommer tillbaka syns snart
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=60')
  })

  it('cachar inte ett svar där ingen källa svarade, så att ett nytt försök når källan', async () => {
    const res = await handleSearch(new URL('https://x/api/sok?q=Storgatan&sources=vafab'), opts)
    expect((await res.json()).failed).toEqual(['vafab'])
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('ger 400 för en orimligt lång fråga utan att fråga källorna', async () => {
    vi.mocked(fetchFn).mockClear()
    const res = await handleSearch(new URL(`https://x/api/sok?q=${'a'.repeat(101)}&sources=uppsala`), opts)
    expect(res.status).toBe(400)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('frågar varje källa en gång och högst tio källor', async () => {
    vi.mocked(fetchFn).mockClear()
    await handleSearch(new URL(`https://x/api/sok?q=Storgatan&sources=${Array(30).fill('uppsala').join(',')}`), opts)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const many = Array.from({ length: 12 }, (_, i) => edp(`k${i}`, `k${i}.test`, 'K'))
    vi.mocked(fetchFn).mockClear()
    await handleSearch(new URL(`https://x/api/sok?q=Storgatan&sources=${many.map((s) => s.id).join(',')}`), { ...opts, sources: many })
    expect(fetchFn).toHaveBeenCalledTimes(10)
  })

  it('särskiljer flera byggnader med samma adress med byggnads-id:t', async () => {
    const orebro = (async () => json(fixture('orebro-search.json'))) as unknown as typeof fetch
    const res = await handleSearch(new URL('https://x/api/sok?q=Storgatan&sources=uppsala'), { ...opts, fetchFn: orebro })
    const { addresses } = (await res.json()) as { addresses: { street: string; detail?: string }[] }
    expect(addresses.filter((a) => a.street === 'Storgatan 8').map((a) => a.detail)).toEqual(['Byggnad 78838', 'Byggnad 81674'])
    expect(addresses.find((a) => a.street === 'Storgatan 3')).not.toHaveProperty('detail')
  })

  it('cachar fulla svar länge', async () => {
    const res = await handleSearch(new URL('https://x/api/sok?q=Storgatan&sources=uppsala'), opts)
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400')
  })

  it('kräver minst tre tecken', async () => {
    const res = await handleSearch(new URL('https://x/api/sok?q=St&sources=uppsala'), opts)
    expect(res.status).toBe(400)
  })
})

describe('handleSchedule', () => {
  it('hittar adressen via id:t och returnerar schemat', async () => {
    const res = await handleSchedule(new URL('https://x/api/schema?source=uppsala&id=storgatan-2_uppsala-4004688'), opts)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.address).toMatchObject({ street: 'Storgatan 2', kommun: 'Uppsala kommun' })
    expect(body.schedule.events[0]).toMatchObject({ date: '2026-11-04', estimated: false })
  })

  it('tar med särskiljaren när flera byggnader har samma adress', async () => {
    const orebro = (async (input: string | URL | Request) =>
      String(input).includes('SearchAdress') ? json(fixture('orebro-search.json')) : json(fixture('uppsala-schedule.json'))) as unknown as typeof fetch
    const res = await handleSchedule(new URL('https://x/api/schema?source=uppsala&id=storgatan-8_örebro-81674'), { ...opts, fetchFn: orebro })
    expect((await res.json()).address).toMatchObject({ street: 'Storgatan 8', detail: 'Byggnad 81674' })
  })

  it('ger 404 för okänd källa och för byggnads-id som inte finns', async () => {
    expect((await handleSchedule(new URL('https://x/api/schema?source=finns-inte&id=a-1'), opts)).status).toBe(404)
    expect((await handleSchedule(new URL('https://x/api/schema?source=uppsala&id=nygatan-9_uppsala-123'), opts)).status).toBe(404)
  })

  it('ger 502 när byggnaden saknas i ett fullt svar, som kan vara avkortat', async () => {
    expect((await handleSchedule(new URL('https://x/api/schema?source=uppsala&id=storgatan-2_uppsala-999'), opts)).status).toBe(502)
  })

  it('ger 502 när källan inte svarar', async () => {
    expect((await handleSchedule(new URL('https://x/api/schema?source=vafab&id=a_b-1'), opts)).status).toBe(502)
  })
})

describe('readId', () => {
  it('avkodar procentkodade id och lämnar andra orörda', () => {
    expect(readId('storgatan-2_uppsala-4004688')).toBe('storgatan-2_uppsala-4004688')
    expect(readId('g%C3%A5gatan-1')).toBe('gågatan-1')
    expect(readId('50%-rabatt')).toBe('50%-rabatt')
  })

  it.each(['', 'a\r\nSUMMARY:x', 'x%0D%0ASUMMARY:x', 'x%00', 'a'.repeat(257)])('avvisar %j', (value) => {
    expect(readId(value)).toBeNull()
  })
})

describe('handleIcs', () => {
  it('ger 404 utan notisfil och utan att fråga källan när id:t har kontrolltecken', async () => {
    vi.mocked(fetchFn).mockClear()
    const res = await handleIcs(new URL('https://x/api/ics?source=uppsala&file=x%250D%250ASUMMARY:Falsk.ics'), opts)
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('BEGIN:VCALENDAR')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('ger en kalenderfil där beräknade datum är märkta', async () => {
    const res = await handleIcs(new URL('https://x/api/ics?source=uppsala&file=storgatan-2_uppsala-4004688.ics'), opts)
    expect(res.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8')
    const text = await res.text()
    expect(text).toContain('UID:storgatan-2_uppsala-4004688-2026-11-04@sopor.hardyson.se')
    expect(text).toContain('(beräknat)')
  })

  const icsUrl = (extra: string, source = 'uppsala') =>
    new URL(`https://x/api/ics?source=${source}&file=storgatan-2_uppsala-4004688.ics${extra}`)

  it('bygger filen med vald påminnelsetid', async () => {
    const text = await (await handleIcs(icsUrl('&reminder=morgon'), opts)).text()
    expect(text).toContain('TRIGGER:PT6H')
    expect(text).not.toContain('TRIGGER:-PT6H')
  })

  it('använder förvalet utan parameter', async () => {
    expect(await (await handleIcs(icsUrl(''), opts)).text()).toContain('TRIGGER:-PT6H')
  })

  it.each(['kvall-18', 'okand', '', 'constructor', '__proto__'])('ger 404 för %j utan att fråga källan', async (value) => {
    vi.mocked(fetchFn).mockClear()
    const res = await handleIcs(icsUrl(`&reminder=${value}`), opts)
    expect(res.status).toBe(404)
    expect(res.headers.get('Cache-Control')).toBe(CACHE_PARTIAL)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('svarar 502 med vald tid när källan är nere, så att kalenderappen behåller det den har', async () => {
    const res = await handleIcs(icsUrl('&reminder=morgon', 'trog'), opts)
    expect(res.status).toBe(502)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('ger notisfilen utan påminnelse när adressen inte finns, även med vald tid', async () => {
    const res = await handleIcs(new URL('https://x/api/ics?source=uppsala&file=nygatan-9_uppsala-123.ics&reminder=morgon'), opts)
    expect(res.status).toBe(200)
    const text = (await res.text()).replace(/\r\n /g, '')
    expect(text).toContain('SUMMARY:Sopor: adressen hittades inte')
    expect(text).not.toContain('BEGIN:VALARM')
  })
})

describe('när källan stavar om adressen', () => {
  /** Orten heter nu något annat, så den exakta sökningen ger inget, men gatan finns kvar. */
  const renamed = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('SearchAdress')) {
      const q = JSON.parse(String(init?.body)).searchText as string
      return json(q.includes(',') ? '{"Succeeded":true,"Buildings":[]}' : fixture('uppsala-search.json'))
    }
    return json(fixture('uppsala-schedule.json'))
  }) as unknown as typeof fetch

  it('hittar adressen på byggnads-id:t med en bredare sökning', async () => {
    const res = await handleSchedule(new URL('https://x/api/schema?source=uppsala&id=storgatan-2_gamla-uppsala-4004688'), {
      ...opts,
      fetchFn: renamed,
    })
    expect(res.status).toBe(200)
    expect((await res.json()).address.locality).toBe('Uppsala')
  })

  it('ger en kalenderhändelse om att söka upp adressen igen när den inte går att hitta', async () => {
    const res = await handleIcs(new URL('https://x/api/ics?source=uppsala&file=nygatan-9_uppsala-123.ics'), opts)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8')
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=3600')
    const text = (await res.text()).replace(/\r\n /g, '')
    expect(text).toContain('SUMMARY:Sopor: adressen hittades inte – sök upp den igen på sopor.hardyson.se')
  })
})

describe('searchCandidates', () => {
  it('prövar exakt adress, gata med nummer och sist bara gatunamnet', () => {
    expect(searchCandidates('storgatan 1, grillby')).toEqual(['storgatan 1, grillby', 'storgatan 1', 'storgatan'])
    expect(searchCandidates('storgatan, byske')).toEqual(['storgatan, byske', 'storgatan'])
  })
})

