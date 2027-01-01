import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { edpAddressId, idHash } from './edp'
import { SourceError } from './http'
import { srvKey } from './srv'
import { UDDEVALLA_URL, uddevallaFind, uddevallaPickups, uddevallaSchedule, uddevallaSearch, uddevallaWasteType } from './uddevalla'

const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '__fixtures__', name), 'utf8')
const unknown = new SourceError('sign.uddevallaenergi.se svarade med ett okänt format')
const json = (body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

const row = (adress = 'Kungsgatan 10', postnr: unknown = '45130', postort = 'Uddevalla') => ({ adress, postort, postnr })
const day = (date: unknown, label: unknown = date) => ({ date, label })
const ADDRESS = { building: { raw: 'Kungsgatan 10', street: 'Kungsgatan 10', locality: 'Uddevalla', buildingId: '45130' }, source: row() as { adress: string; postort: string; postnr: string } }

/** Sökningen svarar med `adresser` och schemat med `tomningar`, som sign.uddevallaenergi.se. */
function fakeUddevalla({ adresser = fixture('uddevalla-adresser.json') as unknown, tomningar = fixture('uddevalla-tomningar.json') as unknown } = {}) {
  return vi.fn(async (input: string | URL | Request) => json(new URL(String(input)).pathname.endsWith('/adress.php') ? adresser : tomningar)) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}
const asked = (fetchFn: ReturnType<typeof vi.fn>, call = 0) => Object.fromEntries(new URL(String(fetchFn.mock.calls[call][0])).searchParams)
const schedule = async (tomningar: unknown, today = '2026-11-04') => uddevallaSchedule(await uddevallaPickups(ADDRESS, fakeUddevalla({ tomningar })), today)

describe('idHash', () => {
  it('är samma hash som SRV:s och får aldrig ändras (regel 3)', () => {
    expect(idHash('100001')).toBe('s9pbrr')
    expect(srvKey('100001')).toBe('s9pbrr')
  })
})

describe('uddevallaSearch', () => {
  it('söker utan orten och det som följer numret', async () => {
    const fetchFn = fakeUddevalla()
    await uddevallaSearch('Södra Drottninggatan 15 -17, Uddevalla', fetchFn)
    await uddevallaSearch('Södra  Drottninggatan 1A', fetchFn)
    expect(String(fetchFn.mock.calls[0][0])).toBe(`${UDDEVALLA_URL}/adress.php?adress=S%C3%B6dra+Drottninggatan+15`)
    expect(asked(fetchFn, 1)).toEqual({ adress: 'Södra Drottninggatan 1' })
  })

  it('låser adress-id:t, med postnumret sist (regel 3)', async () => {
    const found = await uddevallaSearch('Kungsgatan', fakeUddevalla())
    expect(found.map((a) => edpAddressId(a.building))).toContain('kungsgatan-10_uddevalla-45130')
  })

  it.each([
    ['ingen lista', { x: 1 }],
    ['adress saknas', [{ postort: 'Uddevalla', postnr: '45130' }]],
    ['tom adress', [row(' ')]],
    ['postnummer i fel format', [row('Kungsgatan 10', 45130)]],
  ])('kastar vid okänd form: %s', async (_, adresser) => {
    await expect(uddevallaSearch('x', fakeUddevalla({ adresser }))).rejects.toEqual(unknown)
  })
})

describe('uddevallaFind', () => {
  const ID = 'kungsgatan-10_uddevalla-45130'

  it('söker på hela gatuadressen, eftersom källan bara ger 50 träffar', async () => {
    const fetchFn = fakeUddevalla({ adresser: [row('Kungsgatan 35 A-B'), row('Kungsgatan 35 A')] })
    const found = await uddevallaFind('kungsgatan-35-a_uddevalla-45130', fetchFn)
    expect(asked(fetchFn)).toEqual({ adress: 'kungsgatan 35 a' })
    expect(found?.source.adress).toBe('Kungsgatan 35 A')
  })

  it('väljer postnumret i id:t när adressen finns flera gånger', async () => {
    const found = await uddevallaFind(ID, fakeUddevalla({ adresser: [row('Kungsgatan 10', '45999'), row()] }))
    expect(found?.source.postnr).toBe('45130')
  })

  it.each(['kungsgatan-10_uddevalla-ebui9d', 'södra-drottninggatan-15-~17_uddevalla-1abc2d'])('hittar ett id från före 2027 och behåller det: %s', async (old) => {
    const found = await uddevallaFind(old, fakeUddevalla({ adresser: [row('Kungsgatan 101'), row(), row('Södra Drottninggatan 15 -17')] }))
    expect(edpAddressId(found!.building)).toBe(old)
    expect(found?.source.postnr).toBe('45130')
  })

  it('gissar inte när ett äldre id passar flera träffar, och ger null för ett oläsbart id', async () => {
    expect(await uddevallaFind('kungsgatan-10_uddevalla-ebui9d', fakeUddevalla({ adresser: [row(), row('Kungsgatan 10', '45999')] }))).toBeNull()
    expect(await uddevallaFind(ID, fakeUddevalla({ adresser: [row('Kungsgatan 101')] }))).toBeNull()
    expect(await uddevallaFind('x', fakeUddevalla())).toBeNull()
  })
})

describe('uddevallaWasteType', () => {
  it('tar bort volymen och läser fraktionen', () => {
    expect(uddevallaWasteType('370 l kärl 1')).toEqual({ fractions: ['karl'], label: 'Fyrfackskärl 1' })
    expect(uddevallaWasteType('370 l kärl 2')).toEqual({ fractions: ['karl'], label: 'Fyrfackskärl 2' })
    expect(uddevallaWasteType('140 l Matkärl')).toEqual({ fractions: ['mat'] })
    expect(uddevallaWasteType('660 l Restavfall')).toEqual({ fractions: ['rest'] })
    expect(uddevallaWasteType('190 l Glas Ofärgat')).toEqual({ fractions: ['glas'] })
    expect(uddevallaWasteType('10 m3 Container')).toEqual({ fractions: ['karl'], label: '10 m3 Container' })
  })
})

describe('uddevallaSchedule', () => {
  it('hämtar med källans egna texter och slår ihop kärlen per dag', async () => {
    const fetchFn = fakeUddevalla()
    const { events } = uddevallaSchedule(await uddevallaPickups(ADDRESS, fetchFn), '2026-11-04')
    expect(asked(fetchFn)).toEqual({ adress: 'Kungsgatan 10', stad: 'Uddevalla', postnummer: '45130' })
    expect(events).toEqual([
      { date: '2026-11-04', fractions: ['rest', 'mat'], estimated: false },
      { date: '2026-11-11', fractions: ['rest', 'mat'], estimated: false },
    ])
  })

  it('läser fyrfackskärlen och tar bort passerade datum', async () => {
    const { events } = await schedule(fixture('uddevalla-tomningar-fyrfack.json'), '2026-11-07')
    expect(events).toEqual([
      { date: '2026-11-20', fractions: ['karl'], estimated: false, labels: { karl: 'Fyrfackskärl 1' } },
      { date: '2026-11-27', fractions: ['karl'], estimated: false, labels: { karl: 'Fyrfackskärl 2' } },
      { date: '2026-12-25', fractions: ['karl'], estimated: false, labels: { karl: 'Fyrfackskärl 2' } },
    ])
  })

  it('visar inte avloppet, som bara har en vecka', async () => {
    const { events } = await schedule({ Slamavskiljare: [day('2027-01-04', 'vecka 1, 2027')], Minireningsverk: [day('2027-01-18', 'mellan vecka 3-4, 2027')], Fettavskiljare: [day('2027-01-05')] })
    expect(events).toEqual([])
  })

  it('varnar när ett kärl bara har en vecka, i stället för att visa datumet som säkert', async () => {
    const { events } = await schedule({ '370 l Restavfall': [day('2027-03-08', 'vecka 10')] })
    expect(events).toEqual([{ date: '2027-03-08', fractions: ['rest'], estimated: true, warning: 'Uddevalla Energi anger bara vecka 10, inte dagen.' }])
  })

  it('ger ett tomt schema för en adress utan tömningar', async () => {
    expect((await schedule([])).events).toEqual([])
  })

  it.each([
    ['en lista med innehåll', [1]],
    ['null', 'null'],
    ['datumen är ingen lista', { '660 l Restavfall': { x: 1 } }],
    ['datum i fel format', { '660 l Restavfall': [day('5 nov')] }],
    ['ett felmeddelande', { error: 'Ogiltig adress' }],
  ])('kastar vid okänd form: %s', async (_, tomningar) => {
    await expect(schedule(tomningar)).rejects.toEqual(unknown)
  })
})
