import { describe, expect, it, vi } from 'vitest'
import { SOURCES } from '../sources/index.js'
import { edpAddressId } from './edp'
import { handleIcs, handleSchedule, handleSearch } from './handlers'
import { hedemoraFind, hedemoraPickups, hedemoraSchedule, hedemoraSearch } from './hedemora'
import { SourceError } from './http'

const unknown = new SourceError('www.hedemoraenergi.se svarade med ett okänt format')
const TODAY = '2026-12-31'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=UTF-8' } })

const row = (id: string, address: string, city: string, nextPickup = '7 januari 2027') => ({ id, address, city, zipCode: '77632', propertyCode: '', nextPickup })
/** Som källans rad: beställarens namn och telefon ligger bredvid datumet och får aldrig följa med. */
const job = (ContentType: string, ExecutionDate: string, more = {}) => ({ ContentType, ExecutionDate, JobTemplate: 'Tömning', IsActive: true, ActionOrderer: 'HEMLIGT NAMN', ActionOrdererPhoneNumber: '070-0000000', ...more })

const ROWS = [
  row('1000001', 'STORGATAN 1', 'LÅNGSHYTTAN'),
  row('1000002', 'STORGATAN 10', 'LÅNGSHYTTAN'),
  row('1000003', 'STORGATAN 3:CD', 'VIKMANSHYTTAN'),
  row('1000004', 'STORGATAN 3A', 'VIKMANSHYTTAN'),
  row('1000005', 'MYRGATAN 3 A', 'HEDEMORA'),
  row('1000006', 'BJÖRKALLÉN 2', 'LÅNGSHYTTAN'),
  row('1000007', 'BJÖRKALLÉN 2', 'VIKMANSHYTTAN'),
  row('1000008', 'Husbyvägen 5', 'DALA_HUSBY'),
  row('1000009', 'BADET PÅLSBENNING/27ADM1', 'HEDEMORA', ''),
  row('1000010', 'GUSSARVSGATAN 3', 'HEDEMORA'),
  row('1000011', 'GUSSARVSGATAN 3', 'HEDEMORA'),
]
const JOBS: Record<string, unknown[]> = {
  '1000001': [job('Matavfall', '2027-01-07'), job('Plast', '2027-01-07'), job('Restavfall', '2027-01-21'), job('Matavfall', '2027-01-21')],
}

/** Som källan: träffar var som helst i adressen, högst tio, och en tom lista för ett okänt id. */
function fakeSource({ rows = ROWS as unknown[], search, calendar }: { rows?: unknown[]; search?: unknown; calendar?: unknown } = {}) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/search')) {
      if (search !== undefined) return json(search)
      const q = (JSON.parse(String(init?.body)) as { address: string }).address.toLowerCase()
      return json({ success: true, results: (rows as typeof ROWS).filter((r) => r.address.toLowerCase().includes(q)).slice(0, 10) })
    }
    return json(calendar ?? { success: true, data: JOBS[url.searchParams.get('pickup_id')!] ?? [] })
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}
const queries = (f: ReturnType<typeof vi.fn>) => f.mock.calls.filter(([u]) => String(u).endsWith('/search')).map(([, init]) => JSON.parse(String((init as RequestInit).body)).address)

describe('hedemoraSearch', () => {
  it('ger gata och ort i vanlig skrift och källans id', async () => {
    const f = fakeSource()
    expect((await hedemoraSearch('Storgatan 1', f)).map((b) => [b.street, b.locality, b.buildingId])).toEqual([
      ['Storgatan 1', 'Långshyttan', '1000001'],
      ['Storgatan 10', 'Långshyttan', '1000002'],
    ])
    expect(new Headers((f.mock.calls[0][1] as RequestInit).headers).get('User-Agent')).toContain('Sopor/')
  })

  it('behåller versaler efter husnumret och rättar understrecket i orten', async () => {
    expect((await hedemoraSearch('Storgatan 3', fakeSource())).map((b) => b.street)).toEqual(['Storgatan 3:CD', 'Storgatan 3A'])
    expect((await hedemoraSearch('Husbyvägen', fakeSource()))[0]).toMatchObject({ street: 'Husbyvägen 5', locality: 'Dala-Husby' })
  })

  it.each(['Myrgatan 3A', 'Myrgatan 3 A', 'myrgatan 3, Hedemora'])('hittar "Myrgatan 3 A" för "%s"', async (q) => {
    const f = fakeSource()
    expect(await hedemoraSearch(q, f)).toHaveLength(1)
    expect(queries(f)).toEqual([expect.stringMatching(/^myrgatan 3$/i)])
  })

  it('frågar också med hela adressen när svaret är fullt', async () => {
    const rows = [...Array.from({ length: 12 }, (_, i) => row(`2${i}`, `ÅSGATAN 1${i} X`, 'HEDEMORA')), row('99', 'ÅSGATAN 1 Z', 'HEDEMORA')]
    const f = fakeSource({ rows })
    expect((await hedemoraSearch('Åsgatan 1 Z', f)).map((b) => b.street)).toContain('Åsgatan 1 Z')
    expect(queries(f)).toEqual(['Åsgatan 1', 'Åsgatan 1 Z'])
  })

  it('ger en tom lista utan träffar', async () => {
    expect(await hedemoraSearch('Xyzgatan', fakeSource())).toEqual([])
  })

  it.each([[{ success: false, message: 'fel' }], [{ success: true }], [[]], [null], [{ success: true, results: [{ id: 1 }] }]])('kastar för %j', async (search) => {
    await expect(hedemoraSearch('Storgatan 1', fakeSource({ search }))).rejects.toThrow(unknown)
  })
})

describe('hedemoraFind', () => {
  const find = async (street: string, rows?: unknown[]) => {
    const wanted = (await hedemoraSearch(street, fakeSource())).at(-1)!
    return { id: edpAddressId(wanted), found: await hedemoraFind(edpAddressId(wanted), fakeSource({ rows })) }
  }

  it.each(['Storgatan 1', 'Storgatan 3', 'Myrgatan 3', 'Björkallén 2', 'Badet', 'Gussarvsgatan 3'])('hittar tillbaka från id:t för %s', async (street) => {
    const { id, found } = await find(street)
    expect(found && edpAddressId(found.building)).toBe(id)
    expect(found?.pickupId).toBe(found?.building.buildingId)
  })

  it('behåller adress-id:t men frågar med källans nya id om det har bytts', async () => {
    const { id, found } = await find('Myrgatan 3', [row('777', 'MYRGATAN 3 A', 'HEDEMORA')])
    expect(edpAddressId(found!.building)).toBe(id)
    expect(found!.pickupId).toBe('777')
  })

  it('gissar inte när id:t är borta och två har samma adress', async () => {
    const { found } = await find('Gussarvsgatan 3', [row('777', 'GUSSARVSGATAN 3', 'HEDEMORA'), row('778', 'GUSSARVSGATAN 3', 'HEDEMORA')])
    expect(found).toBeNull()
  })
})

describe('schemat', () => {
  it('frågar ett år framåt och läser bara fraktion och datum', async () => {
    const f = fakeSource()
    const pickups = await hedemoraPickups('1000001', TODAY, f)
    const url = new URL(String(f.mock.calls[0][0]))
    expect(Object.fromEntries(url.searchParams)).toEqual({ pickup_id: '1000001', start_date: '2026-12-31', end_date: '2027-12-31' })
    expect(pickups[0]).toEqual({ type: 'Matavfall', date: '2027-01-07' })
    expect(JSON.stringify(pickups)).not.toMatch(/HEMLIGT|070/)
    expect(hedemoraSchedule(pickups, TODAY).events).toEqual([
      { date: '2027-01-07', fractions: ['plast', 'mat'], estimated: false },
      { date: '2027-01-21', fractions: ['rest', 'mat'], estimated: false },
    ])
  })

  it('tar bara med aktiva tömningar, och varken slam eller passerade datum', async () => {
    const data = [job('Slam', '2027-05-10', { JobTemplate: 'Tömning kbm' }), job('Matavfall', '2027-01-07', { IsActive: false }), job('Restavfall', '2027-01-08', { JobTemplate: 'Byte av kärl' }), job('Plast', '2026-12-30'), job('Papper', '2027-02-01')]
    const pickups = await hedemoraPickups('1', TODAY, fakeSource({ calendar: { success: true, data } }))
    expect(hedemoraSchedule(pickups, TODAY).events.map((e) => e.date)).toEqual(['2027-02-01'])
  })

  it.each([['Glas', { success: true, data: [job('Glas', '7 januari')] }], ['typ', { success: true, data: [{ ExecutionDate: '2027-01-07', JobTemplate: 'Tömning' }] }], ['data', { success: true }], ['success', { success: false, data: [] }]])('kastar för okänd form (%s)', async (_, calendar) => {
    await expect(hedemoraPickups('1', TODAY, fakeSource({ calendar }))).rejects.toThrow(unknown)
  })
})

describe('genom API:t', () => {
  const opts = (fetchFn: typeof fetch) => ({ fetchFn, sources: [SOURCES.find((s) => s.id === 'hedemora')!], now: new Date('2026-12-31T12:00:00Z') })
  const url = (path: string) => new URL(`https://preview.test${path}`)
  const ID = 'storgatan-1_långshyttan-1000001'

  it('söker med ort och skiljer lika adresser åt', async () => {
    const search = async (q: string) => (await (await handleSearch(url(`/api/sok?sources=hedemora&q=${encodeURIComponent(q)}`), opts(fakeSource()))).json()).addresses
    expect((await search('Björkallén 2, Vikmanshyttan')).map((a: { id: string }) => a.id)).toEqual(['björkallén-2_vikmanshyttan-1000007'])
    const twins = await search('Gussarvsgatan 3')
    expect(twins).toHaveLength(2)
    expect(twins[0].kommun).toBe('Hedemora kommun')
    expect(twins[0].detail).not.toBe(twins[1].detail)
  })

  it('ger schemat och kalendern för ett id', async () => {
    const res = await handleSchedule(url(`/api/schema?source=hedemora&id=${encodeURIComponent(ID)}`), opts(fakeSource()))
    expect((await res.json()).schedule.events).toHaveLength(2)
    const ics = await handleIcs(url(`/api/ics?source=hedemora&file=${encodeURIComponent(ID)}.ics`), opts(fakeSource()))
    expect(ics.status).toBe(200)
    expect(await ics.text()).toContain('20270107')
  })

  it('tömmer aldrig en kalender: okänt id och tomt schema ger 502', async () => {
    const ics = (id: string, f = fakeSource()) => handleIcs(url(`/api/ics?source=hedemora&file=${encodeURIComponent(id)}.ics`), opts(f))
    expect((await ics('storgatan-99_långshyttan-5')).status).toBe(502)
    expect((await ics(ID, fakeSource({ calendar: { success: true, data: [] } }))).status).toBe(502)
  })
})
