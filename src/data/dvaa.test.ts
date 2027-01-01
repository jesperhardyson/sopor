import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { addDays, isoWeek, weekdayIndex } from '@/domain/dates'

// Dala Vatten och Avfalls scheman per trakt (docs/specs/2026-11-17-dala-vatten-och-avfall.md). Källan
// har skrivfel, så varje datum kontrolleras mot traktens veckodag och fraktionens steg.
const read = (file: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../..', file), 'utf8'))
const KOMMUNER = { gagnef: 10, leksand: 10, rattvik: 8, vansbro: 7 }
const YEARS = [2026, 2027]
const WEEKDAY: Record<string, number> = { mandag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5 }
const STEP: Record<string, number> = { mat: 14, rest: 42, plast: 42, papper: 42 }
const GLASS_STEP = 84

type Events = { date: string; fractions: string[] }[]
type Area = { id: string; schedule: string; label: string; day: string; places: string[]; streets: string[]; searchTerms: string[] }

const areasOf = (kommun: string, year: number): Area[] => read(`data/dvaa-${kommun}/${year}/omraden.json`).areas
const schedulesOf = (kommun: string, year: number): Record<string, { events: Events }> => read(`data/dvaa-${kommun}/${year}/schedules.json`).schedules
const datesOf = (events: Events, fraction: string) => events.filter((e) => e.fractions.includes(fraction)).map((e) => e.date)

describe.each(Object.entries(KOMMUNER).flatMap(([kommun, count]) => YEARS.map((year) => ({ kommun, count, year }))))('Dala Vatten och Avfall i $kommun $year', ({ kommun, count, year }) => {
  const schedules = schedulesOf(kommun, year)
  const areas = areasOf(kommun, year)

  it('har ett område per trakt, med id efter dag och vecka', () => {
    expect(areas).toHaveLength(count)
    for (const a of areas) {
      expect(a.id).toMatch(/^(jamn|udda)-(mandag|tisdag|onsdag|torsdag|fredag)$/)
      expect(a.schedule).toBe(a.id)
      expect(a.searchTerms).toContain(`trakt ${a.label.replace('Område ', '')}`)
      expect(schedules[a.id]).toBeDefined()
    }
  })

  it('skriver ut den vecka som datumen har', () => {
    for (const a of areas) {
      // Sista tömningen 2026 kan ligga i vecka 53, så första datumet avgör.
      const odd = isoWeek(datesOf(schedules[a.id].events, 'mat')[0]).week % 2 === 1
      expect(a.day, a.id).toMatch(odd ? /udda vecka$/ : /jämn vecka$/)
    }
  })

  it.each(Object.keys(STEP))('har %s på traktens veckodag med rätt steg', (fraction) => {
    for (const [id, { events }] of Object.entries(schedules)) {
      const dates = datesOf(events, fraction)
      expect(dates.length, `${id} ${fraction}`).toBeGreaterThan(6)
      for (const date of dates) expect(weekdayIndex(date), `${id} ${date}`).toBe(WEEKDAY[id.split('-')[1]])
      dates.slice(1).forEach((date, i) => expect(date, `${id} ${fraction} efter ${dates[i]}`).toBe(addDays(dates[i], STEP[fraction])))
    }
  })
})

describe.each(Object.keys(KOMMUNER))('Dala Vatten och Avfall i %s över årsskiftet', (kommun) => {
  const [before, after] = YEARS.map((year) => schedulesOf(kommun, year))

  it('behåller områdenas id, nummer och platser', () => {
    const fixed = (year: number) => areasOf(kommun, year).map(({ id, label, places, streets, searchTerms }) => ({ id, label, places, streets, searchTerms }))
    expect(fixed(2027)).toEqual(fixed(2026))
  })

  it.each(Object.keys(STEP))('fortsätter %s med samma steg, utan glapp eller dubbletter', (fraction) => {
    for (const id of Object.keys(before)) {
      expect(datesOf(after[id].events, fraction)[0], id).toBe(addDays(datesOf(before[id].events, fraction).at(-1)!, STEP[fraction]))
    }
  })

  it('täcker hela 2027', () => {
    for (const [id, { events }] of Object.entries(after)) {
      for (const [fraction, step] of Object.entries(STEP)) expect(addDays(datesOf(events, fraction).at(-1)!, step) > '2027-12-31', `${id} ${fraction}`).toBe(true)
    }
  })

  it('har glas var 12:e vecka, vardagen efter att plasten har tömts', () => {
    for (const [id, { events }] of Object.entries(after)) {
      const glass = datesOf(events, 'glas')
      expect(glass.length, id).toBeGreaterThanOrEqual(4)
      glass.slice(1).forEach((date, i) => expect(date, id).toBe(addDays(glass[i], GLASS_STEP)))
      // Glaset 4 januari följer på plasten 1 januari, som ligger i 2026 års fil.
      const plastic = [...datesOf(before[id].events, 'plast'), ...datesOf(events, 'plast')]
      for (const date of glass) expect(plastic, `${id} ${date}`).toContain(addDays(date, id.endsWith('fredag') ? -3 : -1))
    }
  })
})

describe('Dala Vatten och Avfalls sökord', () => {
  const terms = (kommun: string, id: string) => areasOf(kommun, 2027).find((a) => a.id === id)!.searchTerms

  it('låter en exakt ort inte dölja ett område där den är en del av namnet', () => {
    expect(terms('leksand', 'jamn-mandag')).toEqual(expect.arrayContaining(['Heden', 'Tällberg']))
    expect(terms('rattvik', 'jamn-onsdag')).toContain('Boda')
    expect(terms('gagnef', 'udda-mandag')).toContain('Tjärna')
  })
})

describe('Dala Vatten och Avfalls rättningar', () => {
  const dates = (kommun: string, id: string, fraction: string, year = 2026) => datesOf(schedulesOf(kommun, year)[id].events, fraction)

  it('läser 1 januari sist i listan som nästa år', () => {
    expect(dates('gagnef', 'udda-fredag', 'mat').at(-1)).toBe('2027-01-01')
    expect(dates('leksand', 'udda-fredag', 'plast').at(-1)).toBe('2027-01-01')
  })

  it('rättar källans skrivfel som specen räknar upp', () => {
    expect(dates('gagnef', 'udda-fredag', 'rest')).toContain('2026-04-10')
    expect(dates('gagnef', 'udda-fredag', 'plast')).toEqual(expect.arrayContaining(['2026-11-20', '2027-01-01']))
    expect(dates('gagnef', 'udda-fredag', 'plast')).not.toContain('2026-12-01')
    expect(dates('gagnef', 'jamn-torsdag', 'mat')[0]).toBe('2026-01-08')
    expect(dates('leksand', 'udda-tisdag', 'rest')).toContain('2026-02-24')
    expect(dates('leksand', 'udda-onsdag', 'rest')).toContain('2026-05-06')
    expect(dates('vansbro', 'jamn-tisdag', 'papper')).toContain('2026-02-17')
  })

  it('lägger till tömningarna som källan har glömt i december 2027', () => {
    expect(dates('leksand', 'jamn-mandag', 'papper', 2027).at(-1)).toBe('2027-12-06')
    expect(dates('leksand', 'jamn-onsdag', 'plast', 2027).at(-1)).toBe('2027-12-08')
  })
})
