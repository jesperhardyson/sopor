import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SVOA_URL } from '../src/server/svoa.js'
import { VASYD_URL } from '../src/server/vasyd.js'
import { NSR_URL } from '../src/server/nsr.js'
import { SRV_URL, srvKey } from '../src/server/srv.js'
import { APPBOLAGET_URL } from '../src/server/appbolaget.js'
import { idHash } from '../src/server/edp.js'
import { ROSLAGSVATTEN_URL } from '../src/server/roslagsvatten.js'
import { BORLANGE_URL } from '../src/server/borlange.js'
import { clearSkaraborgCache, SKARABORG_PAGE, SKARABORG_URL } from '../src/server/skaraborg.js'
import { HEDEMORA_URL } from '../src/server/hedemora.js'
import { UDDEVALLA_URL } from '../src/server/uddevalla.js'
import type { Source } from '../src/sources/index.js'
import { MSVA_URL } from '../src/server/msva.js'
import { TELGE_URL } from '../src/server/telge.js'
import { VAKIN_URL } from '../src/server/vakin.js'
import { plannerAddressId } from '../src/server/fetchplanner.js'
import { clearVomCache, vomAddressId } from '../src/server/vom.js'

const MIVA_URL = 'https://miva.se/kundservice/sjalvservice/sophamtning/nar-kommer-sopbilen'
const MIVA_APP = '12.5e486747177feaef88f29850'
import { addDays } from '../src/domain/dates'
import { checkAppbolagetSource, checkBorlangeSource, checkEdpSource, checkMsvaSource, checkNsrSource, checkRoslagsvattenSource, checkTelgeSource, checkVakinSource, checkFetchPlannerSource, checkVomSource, checkSrvSource, checkUddevallaSource, checkSkaraborgSource, checkHedemoraSource, checkSvoaSource, checkVasydSource, checkStaticSource, checkViaSite, unreachableFromHere } from './source-checks'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
const html = () => new Response('<html>Logga in</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })

const source: Source = {
  id: 'test',
  name: 'Testkommun',
  url: 'https://test.example.se',
  kommuner: [{ code: '9999', name: 'Testkommun' }],
  config: { system: 'edp', baseUrl: 'https://edp.example.se/FutureWeb' },
}
const today = '2026-11-02'
const probe = 'Storgatan 1, Test'
const rest = { WasteType: 'Restavfall', NextWastePickup: '2026-11-10', WastePickupsPerYear: 26, WastePickupFrequency: 'Varannan vecka' }

/** Svarar på sökningen och schemat med det som anges. Ett Response skickas som det är. */
function fakeEdp(search: unknown, schedule: unknown = { RhServices: [rest] }) {
  return vi.fn(async (input: string | URL | Request) => {
    const body = new URL(String(input)).pathname.endsWith('/SearchAdress') ? search : schedule
    if (body instanceof Error) throw body
    return body instanceof Response ? body : json(body)
  }) as unknown as typeof fetch
}
const found = { Succeeded: true, Buildings: ['Storgatan 1, Test (1)'] }
const check = (fetchFn: typeof fetch) => checkEdpSource(source, probe, today, fetchFn)

describe('checkEdpSource', () => {
  it('fungerar när sökningen ger adresser och schemat har tömningar framåt', async () => {
    expect(await check(fakeEdp(found))).toMatchObject({
      sourceId: 'test',
      name: 'Testkommun',
      state: 'fungerar',
      baseUrl: 'https://edp.example.se/FutureWeb',
      probe,
      unknownWasteTypes: [],
    })
  })

  it('svarar inte vid nätverksfel', async () => {
    const r = await check(fakeEdp(new TypeError('fetch failed')))
    expect(r.state).toBe('svarar-inte')
    expect(r.error).toContain('Ingen kontakt med edp.example.se')
    expect(r.unknownWasteTypes).toBeUndefined()
  })

  it('svarar inte vid 502 på sökningen', async () => {
    expect((await check(fakeEdp(new Response('', { status: 502 })))).state).toBe('svarar-inte')
  })

  it('svarar inte vid 503 på schemat, fast sökningen fungerar', async () => {
    const r = await check(fakeEdp(found, new Response('', { status: 503 })))
    expect(r.state).toBe('svarar-inte')
    expect(r.unknownWasteTypes).toBeUndefined()
  })

  it.each([403, 408, 429])('svarar inte när källan blockerar eller begränsar anrop (%i)', async (status) => {
    expect((await check(fakeEdp(new Response('', { status })))).state).toBe('svarar-inte')
  })

  it('har nytt format när en inloggningssida kommer i stället för JSON', async () => {
    const r = await check(fakeEdp(html()))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('svarade inte med JSON')
  })

  it('har nytt format vid 404, när sökvägen inte finns längre', async () => {
    expect((await check(fakeEdp(new Response('Not found', { status: 404 })))).state).toBe('nytt-format')
  })

  it('har nytt format när svaret saknar Buildings', async () => {
    expect((await check(fakeEdp({ Succeeded: true })))).toMatchObject({ state: 'nytt-format' })
  })

  it('har nytt format när ingen adress går att tolka', async () => {
    expect((await check(fakeEdp({ Succeeded: true, Buildings: ['skräp'] })))).toMatchObject({ state: 'nytt-format' })
  })

  it('har nytt format när schemat saknar RhServices', async () => {
    expect((await check(fakeEdp(found, { Något: [] })))).toMatchObject({ state: 'nytt-format' })
  })

  it('är tom när sökningen svarar utan adresser', async () => {
    expect((await check(fakeEdp({ Succeeded: true, Buildings: [] })))).toMatchObject({ state: 'tom' })
  })

  it('har inga tömningar när ingen ligger inom 60 dagar', async () => {
    const later = { ...rest, NextWastePickup: '2027-03-01', WastePickupsPerYear: 0 }
    expect((await check(fakeEdp(found, { RhServices: [later] })))).toMatchObject({ state: 'inga-tomningar' })
  })

  it('listar okända avfallstyper men fungerar ändå', async () => {
    const bulky = { ...rest, WasteType: 'Grovavfall' }
    expect(await check(fakeEdp(found, { RhServices: [rest, bulky] }))).toMatchObject({
      state: 'fungerar',
      unknownWasteTypes: ['Grovavfall'],
    })
  })
})

describe('unreachableFromHere', () => {
  const base = { sourceId: 'test', name: 'Testkommun' }

  it('gäller källor som inte svarar och svar som inte är JSON, som en brandväggs spärrsida', () => {
    expect(unreachableFromHere({ ...base, state: 'svarar-inte', error: 'Ingen kontakt med edp.example.se: timeout' })).toBe(true)
    expect(unreachableFromHere({ ...base, state: 'nytt-format', error: 'edp.example.se svarade inte med JSON' })).toBe(true)
  })

  it('gäller inte svar som kom fram men är fel', () => {
    expect(unreachableFromHere({ ...base, state: 'nytt-format', error: 'edp.example.se svarade 404' })).toBe(false)
    expect(unreachableFromHere({ ...base, state: 'nytt-format', error: 'Svaret saknar Buildings' })).toBe(false)
    expect(unreachableFromHere({ ...base, state: 'tom' })).toBe(false)
    expect(unreachableFromHere({ ...base, state: 'fungerar' })).toBe(false)
  })
})

describe('checkViaSite', () => {
  const site = 'https://sopor.example.se'
  const addressUrl = `${site}/api/v1/adress/test/storgatan-1_test-1`
  const hit = { apiVersion: '1', addresses: [{ id: 'storgatan-1_test-1', url: addressUrl }], failed: [] }
  const schedule = (dates: string[]) => ({ apiVersion: '1', today, events: dates.map((date) => ({ date, fractions: ['rest'] })) })

  /** Svarar på sajtens sökning och adressida. Ett Response skickas som det är. */
  function fakeSite(search: unknown, address: unknown = schedule(['2026-11-10'])) {
    return vi.fn(async (input: string | URL | Request) => {
      const body = new URL(String(input)).pathname === '/api/v1/sok' ? search : address
      return body instanceof Response ? body : json(body)
    }) as unknown as typeof fetch
  }
  const viaSite = (fetchFn: typeof fetch) => checkViaSite(source, probe, today, fetchFn, site)

  it('fungerar när sajten hittar adressen och schemat har tömningar framåt', async () => {
    expect(await viaSite(fakeSite(hit))).toMatchObject({ sourceId: 'test', state: 'fungerar', via: 'sajten' })
  })

  it('frågar bara den här källan och går förbi CDN-cachen', async () => {
    const fetchFn = fakeSite(hit)
    await viaSite(fetchFn)
    const [search, address] = vi.mocked(fetchFn).mock.calls.map(([input]) => new URL(String(input)))
    expect(search.searchParams.get('q')).toBe(probe)
    expect(search.searchParams.get('kalla')).toBe('test')
    expect(search.searchParams.get('kontroll')).toBeTruthy()
    expect(`${address.origin}${address.pathname}`).toBe(addressUrl)
    expect(address.searchParams.get('kontroll')).toBeTruthy()
  })

  it('vet inget om avfallstyperna, eftersom sajten inte visar källans råa svar', async () => {
    expect((await viaSite(fakeSite(hit))).unknownWasteTypes).toBeUndefined()
  })

  it('svarar inte när sajten säger att källan inte svarade på sökningen', async () => {
    const r = await viaSite(fakeSite({ ...hit, addresses: [], failed: ['test'] }))
    expect(r).toMatchObject({ state: 'svarar-inte', error: 'Sajten fick inget svar från källan' })
  })

  it('svarar inte när sajten inte får något schema', async () => {
    const r = await viaSite(fakeSite(hit, new Response('{}', { status: 502 })))
    expect(r).toMatchObject({ state: 'svarar-inte', error: 'sopor.example.se svarade 502' })
  })

  it('är tom när sajten inte hittar adressen', async () => {
    expect((await viaSite(fakeSite({ ...hit, addresses: [] }))).state).toBe('tom')
  })

  it('har inga tömningar när ingen ligger inom 60 dagar', async () => {
    expect((await viaSite(fakeSite(hit, schedule(['2027-03-01'])))).state).toBe('inga-tomningar')
  })
})

describe('checkStaticSource', () => {
  const staticSource: Source = { ...source, config: { system: 'static' } }

  it('säger till när schemat snart tar slut', () => {
    expect(checkStaticSource(staticSource, ['2026-12-31'], today)).toMatchObject({ state: 'schemat-tar-slut' })
  })

  // Nästa års schema läggs in för hand, och kommunerna publicerar ofta sent: fyra månaders förvarning.
  it('säger till redan 120 dagar innan schemat tar slut', () => {
    expect(checkStaticSource(staticSource, [addDays(today, 119)], today)).toMatchObject({ state: 'schemat-tar-slut', error: `Schemat gäller till ${addDays(today, 119)}` })
    expect(checkStaticSource(staticSource, [addDays(today, 120)], today)).toMatchObject({ state: 'fungerar' })
  })

  it('fungerar när schemat räcker längre, och räknar det senaste året', () => {
    expect(checkStaticSource(staticSource, ['2026-12-31', '2027-06-30'], today)).toMatchObject({ state: 'fungerar' })
  })

  it('säger till när det inte finns någon datafil', () => {
    expect(checkStaticSource(staticSource, [], today)).toMatchObject({ state: 'schemat-tar-slut' })
  })
})

describe('checkSvoaSource', () => {
  const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../src/server/__fixtures__', name), 'utf8')
  const stockholm: Source = { ...source, id: 'stockholm', name: 'Stockholm Vatten och Avfall', config: { system: 'svoa' } }
  const probe = 'Hjortronvägen 3, Bromma, 168 59'
  const svoa = (addresses: unknown, schedule: unknown = fixture('svoa-schema.json')) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = new URL(String(input)).pathname.endsWith('/AutoCompleteMe') ? addresses : schedule
      if (body instanceof Error) throw body
      return body instanceof Response ? body : new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const checkSvoa = (fetchFn: typeof fetch) => checkSvoaSource(stockholm, probe, today, fetchFn)

  it('fungerar med de sparade svaren', async () => {
    expect(await checkSvoa(svoa(fixture('svoa-adresser.json')))).toMatchObject({
      sourceId: 'stockholm',
      state: 'fungerar',
      baseUrl: SVOA_URL,
      probe,
      unknownWasteTypes: [],
    })
  })

  it('svarar inte vid timeout', async () => {
    expect((await checkSvoa(svoa(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format när svaret har okänd form', async () => {
    expect((await checkSvoa(svoa({ x: 1 }))).state).toBe('nytt-format')
    expect((await checkSvoa(svoa(fixture('svoa-adresser.json'), { x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när adressökningen inte hittar något', async () => {
    expect((await checkSvoa(svoa([]))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressen inte längre matchar, som uppslaget kräver', async () => {
    const changed = [{ value: 'Hjortronvägen 3A, Bromma, 168 59', data: '168 59' }]
    const r = await checkSvoa(svoa(changed))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('Hjortronvägen 3, Bromma, 168 59')
  })

  it('har inga tömningar när kontrolladressen saknar villatjänst', async () => {
    expect((await checkSvoa(svoa(fixture('svoa-adresser.json'), []))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända grupper och frekvenser', async () => {
    const schedule = [
      { group: 'Kärl 1 - restavfall och matavfall', fetchFrequency: 'Var 14:e dag', executionDate: '2026-11-04' },
      { group: 'Kärl 9 - farligt avfall', fetchFrequency: 'Varannan vecka', executionDate: '2026-11-05' },
    ]
    expect((await checkSvoa(svoa(fixture('svoa-adresser.json'), schedule))).unknownWasteTypes).toEqual([
      'Kärl 9 - farligt avfall',
      'Frekvens: Var 14:e dag',
    ])
  })
})

describe('checkVasydSource', () => {
  const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../src/server/__fixtures__', name), 'utf8')
  const vasyd: Source = { ...source, id: 'vasyd', name: 'VA Syd', config: { system: 'vasyd' } }
  const probe = 'Limhamnsvägen 50, Malmö'
  const hit = JSON.stringify({ items: [{ street: probe, id: '104904' }], meta: { success: true } })
  const respond = (addresses: unknown, schedule: unknown = fixture('vasyd-schema.json')) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = new URL(String(input)).pathname.endsWith('/buildingaddresssearch') ? addresses : schedule
      if (body instanceof Error) throw body
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const checkVasyd = (fetchFn: typeof fetch) => checkVasydSource(vasyd, probe, today, fetchFn)
  const items = (list: unknown[]) => ({ items: list, meta: { success: true } })

  it('fungerar med de sparade svaren', async () => {
    expect(await checkVasyd(respond(hit))).toMatchObject({ state: 'fungerar', baseUrl: VASYD_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await checkVasyd(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await checkVasyd(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await checkVasyd(respond(items([])))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressen inte finns bland träffarna', async () => {
    const r = await checkVasyd(respond(items([{ street: 'Limhamnsvägen 52, Malmö', id: '1' }])))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain(probe)
  })

  it('rapporterar okända avfallstyper och frekvenser, men inte trädgårdsavfall', async () => {
    const schedule = items([
      { wasteType: 'Grovavfall', wastePickupFrequency: 'Onsdag varje vecka', nextWastePickup: '2026-11-04' },
      { wasteType: 'Restavfall', wastePickupFrequency: 'Varannan onsdag', nextWastePickup: '2026-11-04' },
      { wasteType: 'Trädgårdsavfall', wastePickupFrequency: 'Onsdag jämn vecka trädgård', nextWastePickup: '2026-11-11' },
    ])
    expect((await checkVasyd(respond(hit, schedule))).unknownWasteTypes).toEqual(['Grovavfall', 'Frekvens: Varannan onsdag'])
  })
})

describe('checkNsrSource', () => {
  const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../src/server/__fixtures__', name), 'utf8')
  const nsr: Source = { ...source, id: 'nsr', name: 'NSR', config: { system: 'nsr' } }
  const probe = 'rosenvägen-3_helsingborg-71d627516ce56271010a40fdb5d01eed'
  const respond = (search: unknown, ics: unknown = fixture('nsr-kalender.ics')) =>
    vi.fn(async (input: string | URL | Request) => {
      const isIcs = String(input).includes('/calendar?')
      const body = isIcs ? ics : search
      if (body instanceof Error) throw body
      const type = isIcs ? 'text/calendar' : 'application/json'
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': type } })
    }) as unknown as typeof fetch
  const checkNsr = (fetchFn: typeof fetch) => checkNsrSource(nsr, probe, '2026-11-03', fetchFn)

  it('fungerar med de sparade svaren, och söker på gatan i adress-id:t', async () => {
    const fetchFn = respond(fixture('nsr-adresser.json'))
    expect(await checkNsr(fetchFn)).toMatchObject({ state: 'fungerar', baseUrl: NSR_URL, probe, unknownWasteTypes: [] })
    expect(String((fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain('query=rosenv%C3%A4gen+3')
  })

  it('svarar inte vid timeout', async () => {
    expect((await checkNsr(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await checkNsr(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await checkNsr(respond({ fp: [], q: 'x' }))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressens id inte längre finns', async () => {
    const r = await checkNsr(respond(fixture('nsr-adresser.json').replace('71d627516ce56271010a40fdb5d01eed', 'ny')))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt id hos NSR')
  })

  it('rapporterar okända avfallstyper, men inte fyrfackskärl och trädgårdsavfall', async () => {
    const search = { fp: [{ id: '71d627516ce56271010a40fdb5d01eed', Adress: 'Rosenvägen 3', Ort: 'Helsingborg', Exec: { Datum: ['2026-11-04', '2026-11-05', '2026-11-06'], AvfallsTyp: ['Grovavfall', 'KÄRL 1', 'Trädgårdsavfall'] } }] }
    expect((await checkNsr(respond(search))).unknownWasteTypes).toEqual(['Grovavfall'])
  })
})

describe('checkSrvSource', () => {
  const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../src/server/__fixtures__', name), 'utf8')
  const srv: Source = { ...source, id: 'srv', name: 'SRV återvinning', config: { system: 'srv' } }
  const probe = `ringvägen-10_huddinge-${srvKey('200001')}`
  const suggestion = (customerId: string) => ({ name: 'Ringvägen 10, HUDDINGE', customerId, address: 'Ringvägen 10', city: 'HUDDINGE' })
  const respond = (kund: unknown, forslag: unknown = { results: [suggestion('200001')] }) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).includes('/getSuggestions?') ? forslag : kund
      if (body instanceof Error) throw body
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json;charset=UTF-8' } })
    }) as unknown as typeof fetch
  const checkSrv = (fetchFn: typeof fetch) => checkSrvSource(srv, probe, '2026-11-04', fetchFn)
  const kund = (containers: unknown[]) => ({ multipleAddresses: false, customerAddresses: [], results: [{ address: 'Ringvägen 10', city: 'HUDDINGE', containers }] })
  const container = (contentType: string, jobTemplate = 'Tömning', containerType = 'Kärl 190 liter grönt') => ({
    contentType,
    containerType,
    calendars: [{ startDate: '2026-11-05', jobTemplate, isActive: true }],
  })

  it('fungerar med de sparade svaren, och söker på gatan i adress-id:t', async () => {
    const fetchFn = respond(fixture('srv-kund.json'))
    expect(await checkSrv(fetchFn)).toMatchObject({ state: 'fungerar', baseUrl: SRV_URL, probe, unknownWasteTypes: [] })
    expect(String((fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain('query=ringv%C3%A4gen+10')
  })

  it('svarar inte vid timeout', async () => {
    expect((await checkSrv(respond(new TypeError('fetch failed'), new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await checkSrv(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när förslagen inte hittar adressen', async () => {
    expect((await checkSrv(respond(fixture('srv-kund.json'), { results: [] }))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressen har fått ett nytt kundnummer och inte är ensam', async () => {
    const r = await checkSrv(respond(fixture('srv-kund.json'), { results: [suggestion('1'), suggestion('2')] }))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt kundnummer hos SRV')
  })

  it('rapporterar okända avfallstyper och jobb, men inte trädgårdstunnor, slam och hemtagning', async () => {
    const containers = [
      container('Grovavfall'),
      container('Trädgårdstunna'),
      container('Slamtömning'),
      container('Kärl 2', 'Tömning', 'Kärl 370 liter två fack'),
      container('Restavfall', 'Hemtagning FNI'),
      container('Restavfall', 'Byte av kärl'),
      container('Restavfall'),
    ]
    expect((await checkSrv(respond(kund(containers)))).unknownWasteTypes).toEqual(['Grovavfall', 'Kärl 2 (Kärl 370 liter två fack)', 'Jobb: Byte av kärl'])
  })
})

describe('checkAppbolagetSource', () => {
  const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../src/server/__fixtures__', name), 'utf8')
  const hassleholm: Source = { ...source, id: 'hassleholm', name: 'Hässleholm Miljö', config: { system: 'appbolaget', unit: 'e34d7050-1b2a-4917-a921-0ea7742d0a6e' } }
  const probe = 'storgatan-1_vinslöv-4fcea8031a2649a1b66fb41a631ed823'
  const respond = ({ adress = fixture('appbolaget-hassleholm-adress.json') as unknown, fastighet = fixture('appbolaget-hassleholm-fastighet.json') as unknown, sok = fixture('appbolaget-hassleholm-sok.json') as unknown } = {}) =>
    vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      const body = url.pathname.endsWith('/search') ? sok : url.pathname.startsWith('/@universal/') ? fastighet : adress
      if (body instanceof Error) throw body
      if (body === 404) return new Response('{"status":404}', { status: 404, headers: { 'Content-Type': 'application/json' } })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkAppbolagetSource(hassleholm, probe, '2026-11-04', fetchFn)

  it('fungerar med de sparade svaren', async () => {
    expect(await check(respond())).toMatchObject({ state: 'fungerar', baseUrl: APPBOLAGET_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond({ adress: new TypeError('fetch failed') }))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await check(respond({ fastighet: { status: 200, data: {} } }))).state).toBe('nytt-format')
  })

  it('är tom när varken adressen eller gatan hittas', async () => {
    expect((await check(respond({ adress: 404, sok: { status: 200, data: [] } }))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressen inte längre finns', async () => {
    const r = await check(respond({ adress: 404 }))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt uuid hos Appbolaget')
  })

  it('rapporterar okända avfallstyper, men inte avgifter, fyrfackskärl och trädgårdsavfall', async () => {
    const service = (description: string, description_verbose = '') => ({ code: { description, description_verbose }, collections: [{ collection_at: '2026-11-05 23:00:00' }] })
    const fastighet = { status: 200, data: { services: [service('Deponi'), service('Budad hämtning'), service('Kärl1', 'Fyrfack kärl 1'), service('Trädgårdsavfall'), service('Restavfall')] } }
    expect((await check(respond({ fastighet }))).unknownWasteTypes).toEqual(['Deponi'])
  })
})

describe('checkSkaraborgSource', () => {
  const skaraborg: Source = { ...source, id: 'skaraborg', name: 'Avfall & Återvinning Skaraborg', config: { system: 'skaraborg' } }
  const probe = 'storgatan-14_falköping-gcr181'
  const page = `<script>h["X-App-Identifier"]="a",h.Authorization="Bearer x"</script>`
  const hit = { Falköping: [{ address: 'Storgatan 14', zip_city: 'Falköping', plant_number: 'A' }] }
  const respond = (search: unknown, bins: unknown[] = [{ type: 'Brännbart', pickup_date: '2026-11-10' }]) =>
    vi.fn(async (input: string | URL | Request) => {
      if (search instanceof Error) throw search
      if (String(input) === SKARABORG_PAGE) return new Response(page, { headers: { 'Content-Type': 'text/html' } })
      return json(String(input).includes('/search') ? search : { bins })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => {
    clearSkaraborgCache()
    return checkSkaraborgSource(skaraborg, probe, today, fetchFn)
  }

  it('fungerar med en tömning inom 60 dagar och rapporterar okända typer', async () => {
    expect(await check(respond(hit))).toMatchObject({ state: 'fungerar', baseUrl: SKARABORG_URL, unknownWasteTypes: [] })
    expect((await check(respond(hit, [{ type: 'Container', pickup_date: '2026-11-10' }]))).unknownWasteTypes).toEqual(['Container'])
  })

  it('skiljer på avbrott, nytt format, tom källa och inga tömningar', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
    expect((await check(respond('x'))).state).toBe('nytt-format')
    expect((await check(respond([]))).state).toBe('tom')
    expect((await check(respond({ Skara: [{ address: 'Storgatan 14', zip_city: 'Skara', plant_number: 'B' }] }))).state).toBe('nytt-format')
    expect((await check(respond(hit, []))).state).toBe('inga-tomningar')
  })
})

describe('checkHedemoraSource', () => {
  const hedemora: Source = { ...source, id: 'hedemora', name: 'Hedemora Energi', config: { system: 'hedemora' } }
  const hit = (address = 'ÅSGATAN 2') => ({ success: true, results: [{ id: '1000001', address, city: 'HEDEMORA' }] })
  const job = (ContentType: string) => ({ ContentType, ExecutionDate: '2026-11-10', JobTemplate: 'Tömning', IsActive: true })
  const respond = (search: unknown, data: unknown[] = [job('Matavfall')]) =>
    vi.fn(async (input: string | URL | Request) => {
      if (search instanceof Error) throw search
      return json(String(input).includes('/search') ? search : { success: true, data })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkHedemoraSource(hedemora, 'åsgatan-2_hedemora-1000001', today, fetchFn)

  it('fungerar med en tömning inom 60 dagar och rapporterar okända typer', async () => {
    expect(await check(respond(hit()))).toMatchObject({ state: 'fungerar', baseUrl: HEDEMORA_URL, unknownWasteTypes: [] })
    expect((await check(respond(hit(), [job('Container')]))).unknownWasteTypes).toEqual(['Container'])
  })

  it('skiljer på avbrott, nytt format, tom källa och inga tömningar', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
    expect((await check(respond('x'))).state).toBe('nytt-format')
    expect((await check(respond({ success: true, results: [] }))).state).toBe('tom')
    expect((await check(respond(hit('ÅSGATAN 20')))).state).toBe('nytt-format')
    expect((await check(respond(hit(), []))).state).toBe('inga-tomningar')
  })
})

describe('checkUddevallaSource', () => {
  const uddevalla: Source = { ...source, id: 'uddevalla', name: 'Uddevalla Energi', config: { system: 'uddevalla' } }
  const probe = `kungsgatan-10_uddevalla-${idHash('A')}`
  const row = (plant_number: string) => ({ plant_number, address: 'Kungsgatan 10, Uddevalla', zip_city: 'Uddevalla' })
  const pickup = (type: string, pickup_date = '2026-11-05') => ({ type, pickup_date, has_deviating_date: false })
  const respond = (adresser: unknown, tomningar: unknown = [pickup('660 l Restavfall')]) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).includes('/address-flat') ? adresser : tomningar
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkUddevallaSource(uddevalla, probe, '2026-11-04', fetchFn)

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond([row('A')]))).toMatchObject({ state: 'fungerar', baseUrl: UDDEVALLA_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await check(respond([]))).state).toBe('tom')
  })

  it('har nytt format när flera träffar har nya värden', async () => {
    const r = await check(respond([row('B'), row('C')]))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt värde hos Uddevalla Energi')
  })

  it('märker om tjänsten börjar svara tomt eller med gamla datum', async () => {
    expect((await check(respond([row('A')], []))).state).toBe('inga-tomningar')
    expect((await check(respond([row('A')], [pickup('660 l Restavfall', '2026-10-01')]))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer, men inte fyrfackskärl', async () => {
    const tomningar = [pickup('10 m3 Container'), pickup('370 l kärl 1'), pickup('140 l Matkärl')]
    expect((await check(respond([row('A')], tomningar))).unknownWasteTypes).toEqual(['10 m3 Container'])
  })
})

describe('checkBorlangeSource', () => {
  const borlange: Source = { ...source, id: 'borlange', name: 'Borlänge Energi', config: { system: 'borlange' } }
  const probe = 'stationsgatan-1-1'
  const row = (id: string) => ({ pickupAddress: 'Stationsgatan 1', id })
  const karl = (contentType: string, disposalDay = 'Tömning torsdag 5 november') => ({ PickupCity: 'Borlänge', PickupAddress: 'Stationsgatan 1', disposalDay, containerId: '1', contentType, hasMultipleCustomers: false })
  const respond = (adresser: unknown, svar: unknown = [karl('Restavfall')]) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).includes('/getAdresses') ? adresser : svar
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkBorlangeSource(borlange, probe, '2026-11-04', fetchFn)

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond([row('1')]))).toMatchObject({ state: 'fungerar', baseUrl: BORLANGE_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format när Sitevision-adressen har ändrats (404)', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch
    const r = await check(fetchFn)
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('404')
  })

  it('har nytt format vid okänd form och okända datum', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
    expect((await check(respond([row('1')], [karl('Restavfall', 'Tömning snart')]))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await check(respond([]))).state).toBe('tom')
  })

  it('har nytt format när flera träffar har nya id', async () => {
    const r = await check(respond([row('8'), row('9')]))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt id hos Borlänge Energi')
  })

  it('märker om tjänsten börjar svara tomt eller med gamla datum', async () => {
    expect((await check(respond([row('1')], []))).state).toBe('inga-tomningar')
    expect((await check(respond([row('1')], [karl('Restavfall', 'Tömning måndag 2 november')]))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer', async () => {
    const svar = [karl('Grovsopor'), karl('Matavfall')]
    expect((await check(respond([row('1')], svar))).unknownWasteTypes).toEqual(['Grovsopor'])
  })
})

describe('checkMsvaSource', () => {
  const msva: Source = { ...source, id: 'msva', name: 'Mittsverige Vatten & Avfall', config: { system: 'msva' } }
  const probe = 'västra-radiogatan-18_sundsvall-85461'
  const row = (schedules: unknown[] = [{ nextPickupDate: '2026-11-18', wasteType: 'WASTE' }], street = 'Västra Radiogatan') => ({
    additionalInformation: '',
    address: { city: 'Sundsvall', houseNumber: '18', postalCode: '85461', street },
    schedules,
  })
  const respond = (body: unknown) =>
    vi.fn(async () => {
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkMsvaSource(msva, probe, '2026-11-06', fetchFn)

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond([row()]))).toMatchObject({ state: 'fungerar', baseUrl: MSVA_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när inget hittas', async () => {
    expect((await check(respond([]))).state).toBe('tom')
  })

  it('har nytt format när bara andra adresser hittas', async () => {
    const r = await check(respond([row(undefined, 'Östermovägen')]))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('hittades inte')
  })

  it('märker om tjänsten slutar ge kommande tömningar', async () => {
    expect((await check(respond([row([])]))).state).toBe('inga-tomningar')
    expect((await check(respond([row([{ nextPickupDate: '2026-11-02', wasteType: 'WASTE' }])]))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer', async () => {
    const rows = [row([{ nextPickupDate: '2026-11-18', wasteType: 'BULKY' }, { nextPickupDate: '2026-11-18', wasteType: 'FOOD' }])]
    expect((await check(respond(rows))).unknownWasteTypes).toEqual(['BULKY'])
  })
})

describe('checkVakinSource', () => {
  const vakin: Source = { ...source, id: 'vakin', name: 'Vakin', config: { system: 'vakin' } }
  const probe = 'berghemsskolan_umeå-90339'
  const row = (zipCode = '90339') => ({ id: 1, label: 'Berghemsskolan, Umeå', value: { zipCode, address: 'Berghemsskolan, Umeå', city: 'UMEÅ' } })
  const pickup = (contentTypes = ['Restavfall'], executionDate = '2026-11-12') => ({ executionDate, contentTypes })
  const respond = (adresser: unknown, schema: unknown = [pickup()]) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).includes('/getAddresses') ? adresser : schema
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkVakinSource(vakin, probe, '2026-11-06', fetchFn)
  const hittad = { data: [row()] }

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond(hittad))).toMatchObject({ state: 'fungerar', baseUrl: VAKIN_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format när Sitevision-adressen har ändrats (404)', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch
    const r = await check(fetchFn)
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('404')
  })

  it('har nytt format vid okänd form och okända datum', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
    expect((await check(respond(hittad, [pickup(['Restavfall'], 'snart')]))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await check(respond({ data: [] }))).state).toBe('tom')
  })

  it('har nytt format när postnumret har ändrats', async () => {
    const r = await check(respond({ data: [row('90340')] }))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt postnummer hos Vakin')
  })

  it('märker om tjänsten slutar ge kommande tömningar', async () => {
    expect((await check(respond(hittad, []))).state).toBe('inga-tomningar')
    expect((await check(respond(hittad, [pickup(['Restavfall'], '2026-11-02')]))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer men inte fett', async () => {
    expect((await check(respond(hittad, [pickup(['Grovsopor', 'Fett', 'Matavfall'])]))).unknownWasteTypes).toEqual(['Grovsopor'])
  })
})

describe('checkTelgeSource', () => {
  const telge: Source = { ...source, id: 'telge', name: 'Telge Återvinning', config: { system: 'telge' } }
  const probe = `bergsgatan-22_södertälje-${idHash('BERGSGATAN 22, SÖDERTÄLJE')}`
  const row = (typeOfWasteDescription = 'Restavfall', date = '2026-11-10T00:00:00', extra = {}) => ({ date, typeOfWasteDescription, typeOfWaste: 'X', title: 'Hämtning', vehicleDescription: '', ...extra })
  const respond = (forslag: unknown, schema: unknown = [row()]) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).includes('/autocomplete/') ? forslag : schema
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkTelgeSource(telge, probe, '2026-11-06', fetchFn)
  const adress = ['BERGSGATAN 22, SÖDERTÄLJE']

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond(adress))).toMatchObject({ state: 'fungerar', baseUrl: TELGE_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form och okända datum', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
    expect((await check(respond(adress, [row('Restavfall', 'snart')]))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await check(respond([]))).state).toBe('tom')
  })

  it('har nytt format när bara andra adresser hittas', async () => {
    const r = await check(respond(['BERGSGATAN 22 A, SÖDERTÄLJE']))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('ny text hos Telge')
  })

  it('märker om tjänsten slutar ge kommande tömningar', async () => {
    expect((await check(respond(adress, []))).state).toBe('inga-tomningar')
    expect((await check(respond(adress, [row('Restavfall', '2026-11-02T00:00:00')]))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer men inte fyrfackskärl eller trädgårdsavfall', async () => {
    const schema = [row('Grovsopor'), row('Trädgårdsavfall'), row('Hemsortering', undefined, { typeOfWaste: 'HEMSORT', vehicleDescription: 'Hemsortering 4-fack', title: 'Kärl 1' })]
    expect((await check(respond(adress, schema))).unknownWasteTypes).toEqual(['Grovsopor'])
  })
})

describe('checkRoslagsvattenSource', () => {
  const vaxholm: Source = { ...source, id: 'vaxholm', name: 'Roslagsvatten', config: { system: 'roslagsvatten', municipality: 'vaxholm' } }
  const probe = `eriksövägen-27_vaxholm-${idHash('A')}`
  const rows = (...bids: string[]) => [{ data: `<ul id="waste-schedule-building-list">${bids.map((b) => `<li data-bid="${b}">Eriksövägen 27, Vaxholm</li>`).join('')}</ul>` }]
  const schema = (type = 'Restavfall', date = '2026-11-05') => [
    { data: `<div class="waste-schedule-results"><div class="waste-schedule-inner"><h3>${type}</h3><p>Frekvens: x</p><p>Nästa hämtning: ${date}</p></div></div>` },
  ]
  const respond = (sok: unknown, kärl: unknown = schema()) =>
    vi.fn(async (input: string | URL | Request) => {
      const body = String(input).endsWith('/search') ? sok : kärl
      if (body instanceof Error) throw body
      if (body instanceof Response) return body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkRoslagsvattenSource(vaxholm, probe, '2026-11-04', fetchFn)

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond(rows('A')))).toMatchObject({ state: 'fungerar', baseUrl: ROSLAGSVATTEN_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format vid okänd form', async () => {
    expect((await check(respond({ x: 1 }))).state).toBe('nytt-format')
  })

  it('är tom när sökningen svarar med sajtens feltext', async () => {
    const error = () => new Response('The website encountered an unexpected error. Try again later.', { status: 500, headers: { 'Content-Type': 'text/html' } })
    expect((await check(vi.fn(async () => error()) as unknown as typeof fetch)).state).toBe('tom')
  })

  it('har nytt format när flera träffar har nya värden', async () => {
    const r = await check(respond(rows('B', 'C')))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain('nytt värde hos Roslagsvatten')
  })

  it('märker om tjänsten börjar svara tomt eller med gamla datum', async () => {
    expect((await check(respond(rows('A'), schema('Restavfall', '')))).state).toBe('inga-tomningar')
    expect((await check(respond(rows('A'), schema('Restavfall', '2026-10-01')))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända kärl men inte fyrfackskärl', async () => {
    expect((await check(respond(rows('A'), schema('Deponi')))).unknownWasteTypes).toEqual(['Deponi'])
    expect((await check(respond(rows('A'), schema('Fyrfack 1')))).unknownWasteTypes).toEqual([])
  })
})

describe('checkFetchPlannerSource', () => {
  const miva: Source = { ...source, id: 'miva', name: 'Miva', config: { system: 'fetchplanner', page: 'https://miva.se/kundservice/sjalvservice/sophamtning/nar-kommer-sopbilen', app: '12.5e486747177feaef88f29850' } }
  const probe = plannerAddressId('Nygatan 2', 'ÖRNSKÖLDSVIK')
  const hit = (ExternalId = 'Var 14:e dag', PickupAddress = 'Nygatan 2') => ({ PickupAddress, PickupCity: 'ÖRNSKÖLDSVIK', ExternalId, ContentTypeName: 'Restavfall' })
  const trip = (typeText = 'Restavfall', pickupDateIso = '2026-11-22T23:00:00.000Z') => ({ text: 'måndag jämna veckor', containers: [{ type: 'household', typeText }], pickupDateIso, nextPickupDateIso: '2026-12-06T23:00:00.000Z' })
  const page = (state: unknown) => `<script>AppRegistry.registerInitialState('${MIVA_APP}',${JSON.stringify(state)});</script>`
  const respond = (sok: unknown, schema: unknown = { route: '/schedule', trips: [trip()] }) =>
    vi.fn(async (input: string | URL | Request) => {
      const details = (new URL(String(input)).searchParams.get(`sv.${MIVA_APP}.route`) ?? '').startsWith('/details/')
      const body = details ? schema : sok
      if (body instanceof Error) throw body
      return new Response(typeof body === 'string' ? body : page(body), { headers: { 'Content-Type': 'text/html;charset=UTF-8' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkFetchPlannerSource(miva, probe, '2026-11-16', fetchFn)
  const hittad = { route: '/', hits: [hit()] }

  it('fungerar med en tömning inom 60 dagar', async () => {
    expect(await check(respond(hittad))).toMatchObject({ state: 'fungerar', baseUrl: MIVA_URL, probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format när appens tillstånd saknas i sidan', async () => {
    expect((await check(respond('<html></html>'))).state).toBe('nytt-format')
    expect((await check(respond(hittad, '<html></html>'))).state).toBe('nytt-format')
  })

  it('är tom när sökningen inte hittar något', async () => {
    expect((await check(respond({ route: '/', hits: [] }))).state).toBe('tom')
  })

  it('har nytt format när kontrolladressen inte finns men gatan har adresser', async () => {
    const r = await check(respond({ route: '/', hits: [hit('Var 14:e dag', 'Nygatan 3')] }))
    expect(r.state).toBe('nytt-format')
    expect(r.error).toContain(plannerAddressId('Nygatan 3', 'ÖRNSKÖLDSVIK'))
  })

  it('märker om tjänsten slutar ge kommande tömningar', async () => {
    expect((await check(respond(hittad, { route: '/schedule', trips: [] }))).state).toBe('inga-tomningar')
  })

  it('rapporterar okända typer och frekvenser', async () => {
    const r = await check(respond({ route: '/', hits: [hit('Var 3:e vecka')] }, { route: '/schedule', trips: [trip('Grovsopor')] }))
    expect(r.unknownWasteTypes).toEqual(['Grovsopor', 'Frekvens: Var 3:e vecka'])
  })

  it('fungerar för FEV, med datumen på kärlen', async () => {
    const FEV_APP = '12.1daee82819540d202c7322ce'
    const fev: Source = { ...source, id: 'fev', name: 'Falu Energi & Vatten', config: { system: 'fetchplanner', page: 'https://fev.se/atervinning/sophamtning.html', app: FEV_APP } }
    const fevPage = (state: unknown) => `<script>AppRegistry.registerInitialState('${FEV_APP}',${JSON.stringify(state)});</script>`
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const details = (new URL(String(input)).searchParams.get(`sv.${FEV_APP}.route`) ?? '').startsWith('/details/')
      const state = details
        ? { address: 'Ekvägen 1', city: 'Falun', trips: [], containers: [{ typeText: 'Matavfall', pickupDateIso: '2026-11-26T23:00:00.000Z', nextPickupDateIso: '2026-12-10T23:00:00.000Z' }] }
        : { hits: [{ PickupAddress: 'Ekvägen 1', PickupCity: 'FALUN', ExternalId: '' }] }
      return new Response(fevPage(state), { headers: { 'Content-Type': 'text/html' } })
    }) as unknown as typeof fetch
    expect(await checkFetchPlannerSource(fev, plannerAddressId('Ekvägen 1', 'FALUN'), '2026-11-17', fetchFn)).toMatchObject({ state: 'fungerar', baseUrl: 'https://fev.se/atervinning/sophamtning.html', unknownWasteTypes: [] })
  })
})

describe('checkVomSource', () => {
  const vom: Source = { ...source, id: 'vom-harjedalen', name: 'Vatten och miljöresurs', config: { system: 'vom', resource: 'a/b' } }
  const probe = vomAddressId('algatan 1', 'sveg')
  const rows = (...codes: string[]) => ({ allAddresses: codes.map((code, i) => ({ ort: 'sveg', hamtstalle: `algatan ${i + 1}`, tbfurenhkorlistarad_strtomningsfrekvenskod: code })) })
  const respond = (body: unknown) =>
    vi.fn(async () => {
      if (body instanceof Error) throw body
      return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
    }) as unknown as typeof fetch
  const check = (fetchFn: typeof fetch) => checkVomSource(vom, probe, '2026-11-17', fetchFn)
  beforeEach(() => clearVomCache())

  it('fungerar med en känd kod', async () => {
    expect(await check(respond(rows('h211', 'h112')))).toMatchObject({ state: 'fungerar', probe, unknownWasteTypes: [] })
  })

  it('svarar inte vid timeout', async () => {
    expect((await check(respond(new TypeError('fetch failed')))).state).toBe('svarar-inte')
  })

  it('har nytt format när listan saknas eller kontrolladressen inte finns', async () => {
    expect((await check(respond({ adresser: [] }))).state).toBe('nytt-format')
    expect((await check(respond({ allAddresses: [{ ort: 'sveg', hamtstalle: 'bygatan 1', tbfurenhkorlistarad_strtomningsfrekvenskod: 'h211' }] }))).state).toBe('nytt-format')
  })

  it('är tom när listan är tom', async () => {
    expect((await check(respond({ allAddresses: [] }))).state).toBe('tom')
  })

  it('har inga tömningar när kontrolladressens kod är okänd', async () => {
    expect((await check(respond(rows('h411')))).state).toBe('inga-tomningar')
  })

  it('rapporterar när mer än 1 % av koderna är okända', async () => {
    expect((await check(respond(rows('h211', 'h411')))).unknownWasteTypes).toEqual(['Okända koder: 1 av 2 adresser (t.ex. h411)'])
  })
})
