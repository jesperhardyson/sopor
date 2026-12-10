import { describe, expect, it, vi } from 'vitest'
import type { AddressIndexFile, AreasIndexFile, ScheduleFile } from '@/data/static-format'
import type { Source } from '@/sources'
import { createStaticProvider } from './static'

const avesta: Source = {
  id: 'avesta',
  name: 'AVA',
  url: 'https://x',
  kommuner: [{ code: '2084', name: 'Avesta kommun' }],
  config: { system: 'static' },
}

const index: AddressIndexFile = {
  sourceId: 'avesta',
  updatedAt: '2026-10-29',
  addresses: [
    ['krylbo-storgatan-12b', 'Storgatan 12 B', 'Krylbo', ['2026-a', '2027-b']],
    ['avesta-storgatan-12', 'Storgatan 12', 'Avesta', ['2026-a']],
    ['trakt-7', 'Avesta tätort', '', ['2026-a'], { detail: 'Måndag · Rest', searchTerms: ['Stallgatan'] }],
  ],
}

const areas: AreasIndexFile = { explanation: 'Så funkar det', help: 'Ring oss', areas: [] }

const files: Record<string, ScheduleFile> = {
  '2026-a': {
    id: '2026-a', validFrom: '2026-01-01', validTo: '2027-01-10', updatedAt: '2026-10-29', bins: [],
    events: [{ date: '2026-11-11', fractions: ['rest'] }, { date: '2027-01-07', fractions: ['mat'] }],
  },
  '2027-b': {
    id: '2027-b', validFrom: '2027-01-01', validTo: '2027-12-31', updatedAt: '2026-12-01', bins: [],
    events: [{ date: '2027-01-05', fractions: ['plast'] }],
  },
}

function fakeFetch(status = 200) {
  return vi.fn(async (url: string) => {
    const body = url === '/data/avesta/addresses.json' ? index : url === '/data/avesta/omraden.json' ? areas : files[url.match(/schedules\/(.+)\.json$/)?.[1] ?? '']
    if (status !== 200 || !body) return new Response('fel', { status: status === 200 ? 404 : status })
    return new Response(JSON.stringify(body), { status: 200 })
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}

describe('createStaticProvider', () => {
  it('hämtar indexet en gång och söker i det', async () => {
    const f = fakeFetch()
    const p = createStaticProvider(avesta, f)
    expect((await p.searchAddresses('storg')).map((a) => a.id)).toHaveLength(2)
    await p.searchAddresses('krylbo')
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('ger adresser med kommun-id', async () => {
    const p = createStaticProvider(avesta, fakeFetch())
    expect(await p.getAddress('krylbo-storgatan-12b')).toEqual({
      id: 'krylbo-storgatan-12b', street: 'Storgatan 12 B', locality: 'Krylbo', sourceId: 'avesta', kommun: 'Avesta kommun',
    })
    expect(await p.getAddress('finns-inte')).toBeNull()
  })

  it('ger detail och searchTerms från indexet', async () => {
    const p = createStaticProvider(avesta, fakeFetch())
    const area = { id: 'trakt-7', street: 'Avesta tätort', locality: '', sourceId: 'avesta', kommun: 'Avesta kommun', detail: 'Måndag · Rest', searchTerms: ['Stallgatan'] }
    expect(await p.getAddress('trakt-7')).toEqual(area)
    expect(await p.searchAddresses('stallgatan')).toEqual([area])
  })

  it('listar områdena från omraden.json', async () => {
    const f = fakeFetch()
    expect(await createStaticProvider(avesta, f).listAreas?.()).toEqual(areas)
    expect(f).toHaveBeenCalledWith('/data/avesta/omraden.json')
  })

  it('slår ihop alla år för adressens schema', async () => {
    const p = createStaticProvider(avesta, fakeFetch())
    const s = await p.getSchedule('krylbo-storgatan-12b')
    expect(s?.events.map((e) => e.date)).toEqual(['2026-11-11', '2027-01-05'])
  })

  it('hämtar varje schemafil en gång, så att en förhämtning återanvänds', async () => {
    const f = fakeFetch()
    const p = createStaticProvider(avesta, f)
    await Promise.all([p.getSchedule('krylbo-storgatan-12b'), p.getSchedule('krylbo-storgatan-12b')])
    await p.getSchedule('avesta-storgatan-12')
    expect(f).toHaveBeenCalledTimes(3) // indexet, 2026-a och 2027-b
  })

  it('hämtar en schemafil igen efter ett fel', async () => {
    let fail = true
    const ok = fakeFetch()
    const f = vi.fn(async (url: string) =>
      fail && url.includes('schedules') ? new Response('', { status: 503 }) : ok(url),
    ) as unknown as typeof fetch
    const p = createStaticProvider(avesta, f)
    await expect(p.getSchedule('avesta-storgatan-12')).rejects.toThrow()
    fail = false
    expect(await p.getSchedule('avesta-storgatan-12')).not.toBeNull()
  })

  it('ger null för okänd adress', async () => {
    expect(await createStaticProvider(avesta, fakeFetch()).getSchedule('finns-inte')).toBeNull()
  })

  it('kastar vid serverfel så att UI:t kan visa felläget', async () => {
    await expect(createStaticProvider(avesta, fakeFetch(500)).getSchedule('krylbo-storgatan-12b')).rejects.toThrow()
  })

  it('försöker igen efter ett fel i stället för att cacha felet', async () => {
    let fail = true
    const ok = fakeFetch()
    const f = vi.fn(async (url: string) => (fail ? new Response('', { status: 503 }) : ok(url))) as unknown as typeof fetch
    const p = createStaticProvider(avesta, f)
    await expect(p.searchAddresses('storg')).rejects.toThrow()
    fail = false
    expect(await p.searchAddresses('storg')).toHaveLength(2)
  })

  it('föreslår adresser vid felstavning', async () => {
    const p = createStaticProvider(avesta, fakeFetch())
    expect((await p.suggestAddresses('Storgtan 12'))[0].id).toBe('avesta-storgatan-12')
  })

  it('pekar på den statiska .ics-filen', () => {
    expect(createStaticProvider(avesta, fakeFetch()).icsUrl('x')).toBe('/ics/avesta/x.ics')
  })
})

describe('dataUpdatedAt', () => {
  it('ger datum för senaste datauppdateringen', async () => {
    expect(await createStaticProvider(avesta, fakeFetch()).dataUpdatedAt()).toBe('2026-10-29')
  })
})

describe('nedlagda områden', () => {
  const withRetired: AddressIndexFile = {
    ...index,
    addresses: [
      ...index.addresses,
      ['trakt-4', 'Krylbo', '', ['2026-a'], { detail: 'Torsdag', searchTerms: ['Lejde'], retiredOn: '2027-01-01' }],
    ],
  }
  const fetchWith = vi.fn(async (url: string) =>
    url === '/data/avesta/addresses.json' ? new Response(JSON.stringify(withRetired)) : new Response('fel', { status: 404 }),
  ) as unknown as typeof fetch

  it('hittas i sökningen fram till dagen före', async () => {
    const p = createStaticProvider(avesta, fetchWith, () => '2026-12-31')
    expect((await p.searchAddresses('Lejde')).map((a) => a.id)).toContain('trakt-4')
  })

  it('hittas inte i sökningen från bytesdagen, men adressen finns kvar för resultatsidan', async () => {
    const p = createStaticProvider(avesta, fetchWith, () => '2027-01-01')
    expect((await p.searchAddresses('Lejde')).map((a) => a.id)).not.toContain('trakt-4')
    expect((await p.suggestAddresses('Lejde')).map((a) => a.id)).not.toContain('trakt-4')
    expect(await p.getAddress('trakt-4')).toEqual(expect.objectContaining({ id: 'trakt-4', street: 'Krylbo' }))
    expect(await p.getAddress('trakt-4')).not.toHaveProperty('retiredOn')
  })
})
