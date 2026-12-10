import { describe, expect, it } from 'vitest'
import { mergeParts } from '@/domain/schedule'
import type { Source } from '@/sources'
import type { AreaChange } from './area-changes'
import { buildMunicipality, DataError, type AreasFile, type SchedulesFile } from './static-format'

const source: Source = {
  id: 'avesta',
  name: 'AVA',
  url: 'https://x',
  kommuner: [{ code: '2084', name: 'Avesta kommun' }],
  config: { system: 'static' },
  selection: 'area',
}

/** Ett år där varje område har ett eget schema med de angivna datumen. */
function year(y: number, areas: Record<string, string[]>, validFrom = `${y}-01-01`) {
  const schedules: SchedulesFile = {
    year: y,
    source: 'test',
    validFrom,
    validTo: `${y + 1}-01-10`,
    updatedAt: `${y - 1}-12-01`,
    schedules: Object.fromEntries(Object.entries(areas).map(([id, dates]) => [id, { name: id, events: dates.map((date) => ({ date, fractions: ['mat' as const] })) }])),
  }
  const file: AreasFile = {
    explanation: 'Förklaring',
    help: 'Hjälp',
    areas: Object.keys(areas).map((id) => ({
      id,
      name: `Namn ${id}`,
      day: 'Måndag',
      label: `Område ${id.toUpperCase()}`,
      schedule: id,
      places: [],
      streets: [],
      searchTerms: [],
      otherDays: [],
    })),
  }
  return { year: y, schedules, addresses: [], areas: file }
}

const y2027 = year(2027, { a: ['2027-03-01', '2027-12-27'], b: ['2027-03-02'] })
const y2028 = year(2028, { a1: ['2028-03-06'], a2: ['2028-03-07'], b: ['2028-03-08'] })

const moved: AreaChange = { id: 'x', date: '2028-01-01', publishedOn: '2027-12-01', moved: [{ place: 'Byn', from: 'b', to: 'a1' }], retired: [] }
const split: AreaChange = { id: 'delning', date: '2028-01-01', publishedOn: '2027-12-01', moved: [], retired: [{ id: 'a', replacedBy: ['a1', 'a2'] }] }

const build = (changes: AreaChange[], years = [y2027, y2028]) => buildMunicipality(years, source, { changes })
const area = (out: ReturnType<typeof build>, id: string) => out.areas!.areas.find((a) => a.id === id)!
const scheduleOf = (out: ReturnType<typeof build>, id: string) => {
  const refs = out.index.addresses.find((a) => a[0] === id)![3]
  return mergeParts(refs.map((ref) => out.scheduleFiles.find((f) => f.id === ref)!))
}
const icsOf = (out: ReturnType<typeof build>, id: string) => out.ics.find((i) => i.addressId === id)!.content

describe('buildMunicipality med ändringsfil', () => {
  it('lägger områdets meddelanden på båda områdena i en flytt', () => {
    const out = build([moved])
    expect(area(out, 'b').messages?.map((m) => m.id)).toEqual(['omrade-x-b'])
    expect(area(out, 'a1').messages?.[0].text).toContain('har Byn flyttat hit från område B')
    expect(area(out, 'a2').messages).toBeUndefined()
  })

  it('ger ett nedlagt område retired, och ett schema som slutar dagen före', () => {
    const out = build([split])
    expect(area(out, 'a').retired).toEqual({ publishedOn: '2027-12-01', on: '2028-01-01', replacedBy: ['a1', 'a2'] })
    expect(area(out, 'a').messages?.[0].id).toBe('omrade-delning-a')
    const schedule = scheduleOf(out, 'a')
    expect(schedule.events.map((e) => e.date)).toEqual(['2027-03-01', '2027-12-27'])
    expect(schedule.validTo).toBe('2027-12-31')
  })

  it('klipper schemat vid en ändring mitt i året', () => {
    const mid = year(2027, { a: ['2027-03-01', '2027-08-02'], b: ['2027-03-02'], c: ['2027-08-03'] })
    const out = build([{ ...split, date: '2027-07-01', publishedOn: '2027-06-01', retired: [{ id: 'a', replacedBy: ['c'] }] }], [mid])
    expect(scheduleOf(out, 'a').events.map((e) => e.date)).toEqual(['2027-03-01'])
    expect(scheduleOf(out, 'a').validTo).toBe('2027-06-30')
    expect(area(out, 'a').dates).toEqual(['2027-03-01'])
  })

  it('låter en efterföljare med en föregångare ärva hämtningarna före bytet', () => {
    const out = build([split])
    expect(scheduleOf(out, 'a1').events.map((e) => e.date)).toEqual(['2027-03-01', '2027-12-27', '2028-03-06'])
  })

  it('låter efterföljaren ärva också vid en ändring mitt i året', () => {
    const mid = year(2027, { a: ['2027-03-01', '2027-08-02'], b: ['2027-03-02'], c: ['2027-08-03'] })
    const out = build([{ ...split, date: '2027-07-01', publishedOn: '2027-06-01', retired: [{ id: 'a', replacedBy: ['c'] }] }], [mid])
    expect(scheduleOf(out, 'c').events.map((e) => e.date)).toEqual(['2027-03-01', '2027-08-03'])
  })

  it('låter inte en efterföljare med två föregångare ärva', () => {
    const merged: AreaChange = { ...split, retired: [{ id: 'a', replacedBy: ['a1'] }, { id: 'b', replacedBy: ['a1'] }] }
    const y = year(2028, { a1: ['2028-03-06'] })
    const out = build([merged], [y2027, y])
    expect(scheduleOf(out, 'a1').events.map((e) => e.date)).toEqual(['2028-03-06'])
  })

  it('ber om nytt område i kalendern på bytesdagen', () => {
    const ics = icsOf(build([split]), 'a')
    expect(ics).toContain('UID:a-2028-01-01@sopor.hardyson.se')
    expect(ics).toContain('SUMMARY:Sopor: välj område igen')
    expect(ics).toContain('https://sopor.hardyson.se/avesta/a')
    expect(ics).not.toContain('UID:a-2028-03')
  })

  it('lägger flyttens text i kalenderns tömningar', () => {
    expect(icsOf(build([moved]), 'a1')).toContain('Orter har flyttat till eller från området')
  })

  it('märker nedlagda områden i adressindexet', () => {
    const row = build([split]).index.addresses.find((a) => a[0] === 'a')!
    expect(row[4]?.retiredOn).toBe('2028-01-01')
  })

  it('är oförändrat utan ändringsfil', () => {
    expect(buildMunicipality([y2027, y2028], source, { changes: [] })).toEqual(buildMunicipality([y2027, y2028], source))
  })

  it('stoppar när ett område inte finns', () => {
    expect(() => build([{ ...moved, moved: [{ place: 'Byn', from: 'finns-inte', to: 'a1' }] }])).toThrow(DataError)
    expect(() => build([{ ...split, retired: [{ id: 'a', replacedBy: ['finns-inte'] }] }])).toThrow(/finns-inte/)
  })

  it('stoppar när målet inte finns det år ändringen gäller', () => {
    expect(() => build([{ ...moved, moved: [{ place: 'Byn', from: 'a1', to: 'a' }] }])).toThrow(/"a".*2028/)
  })

  it('stoppar när ett nedlagt område finns kvar ett senare år', () => {
    const y = year(2028, { a: ['2028-03-05'], a1: ['2028-03-06'], a2: ['2028-03-07'], b: ['2028-03-08'] })
    expect(() => build([split], [y2027, y])).toThrow(/"a".*2028/)
  })

  it('stoppar när källan inte har områden', () => {
    const plain = { year: 2027, schedules: y2027.schedules, addresses: [] }
    expect(() => buildMunicipality([plain], source, { changes: [moved] })).toThrow(/områden/)
  })
})

describe('kalendern när orter har flyttat', () => {
  it('märker första tömningen från bytesdagen i båda områdena', () => {
    const out = build([moved])
    expect(icsOf(out, 'b')).toContain('SUMMARY:Sopor: Matavfall – kontrollera ditt område')
    expect(icsOf(out, 'a1')).toMatch(/SUMMARY:Sopor: Matavfall – kontrollera ditt område/)
    expect(icsOf(out, 'a2')).not.toContain('kontrollera ditt område')
    expect(icsOf(out, 'b').match(/– kontrollera ditt område/g)).toHaveLength(2)
  })
})

describe('områdesfilen när orter har flyttat', () => {
  it('ger båda områdena bytesdagen, så att områdessidan kan visa den', () => {
    const out = build([moved])
    expect(area(out, 'b').movedOn).toBe('2028-01-01')
    expect(area(out, 'a1').movedOn).toBe('2028-01-01')
    expect(area(out, 'a2').movedOn).toBeUndefined()
  })
})
