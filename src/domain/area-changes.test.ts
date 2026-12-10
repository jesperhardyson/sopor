import { describe, expect, it } from 'vitest'
import { movedMessage, retiredMessage, type AreaChange } from './area-changes'

const names: Record<string, string> = {
  'trakt-1': 'område 1',
  'trakt-3': 'område 3',
  'trakt-6': 'område 6',
  'trakt-8': 'område 8',
  'trakt-4': 'område 4',
  'trakt-4-norr': 'område 4 norr',
  'trakt-4-soder': 'område 4 söder',
  'trakt-9': 'område 9',
}
const nameOf = (id: string) => names[id] ?? id

const avesta: AreaChange = {
  id: '2027',
  date: '2027-01-01',
  publishedOn: '2026-12-09',
  moved: [
    { place: 'Jularbo', from: 'trakt-8', to: 'trakt-3' },
    { place: 'Baggbo', from: 'trakt-1', to: 'trakt-8' },
  ],
  retired: [],
}

describe('movedMessage', () => {
  it('beskriver orter som flyttar ut och in', () => {
    expect(movedMessage(avesta, 'trakt-8', nameOf)).toEqual({
      id: 'omrade-2027-trakt-8',
      title: 'Orter har flyttat till eller från området',
      text: 'Från 1 januari 2027 hör Jularbo till område 3. Baggbo har flyttat hit från område 1. Bor du på någon av orterna, välj område igen.',
      validFrom: '2026-12-09',
      validTo: '2027-04-01',
    })
  })

  it('slår ihop orter till samma område', () => {
    const change = {
      ...avesta,
      moved: ['Jularbo', 'Kaplansgården', 'Mästerbo'].map((place) => ({ place, from: 'trakt-8', to: 'trakt-3' })),
    }
    expect(movedMessage(change, 'trakt-8', nameOf)?.text).toBe(
      'Från 1 januari 2027 hör Jularbo, Kaplansgården och Mästerbo till område 3. Bor du på någon av orterna, välj område igen.',
    )
  })

  it('har bara orter åt ena hållet', () => {
    expect(movedMessage(avesta, 'trakt-1', nameOf)?.text).toBe(
      'Från 1 januari 2027 hör Baggbo till område 8. Bor du på någon av orterna, välj område igen.',
    )
    expect(movedMessage(avesta, 'trakt-3', nameOf)?.text).toBe(
      'Från 1 januari 2027 har Jularbo flyttat hit från område 8. Bor du på någon av orterna, välj område igen.',
    )
  })

  it('räknar upp flera grannområden', () => {
    const change = {
      ...avesta,
      moved: [
        { place: 'Baggbo', from: 'trakt-1', to: 'trakt-8' },
        { place: 'Isaksbo', from: 'trakt-6', to: 'trakt-8' },
      ],
    }
    expect(movedMessage(change, 'trakt-8', nameOf)?.text).toBe(
      'Från 1 januari 2027 har Baggbo flyttat hit från område 1 och Isaksbo från område 6. Bor du på någon av orterna, välj område igen.',
    )
  })

  it('ger null för ett område utan flyttar', () => {
    expect(movedMessage(avesta, 'trakt-9', nameOf)).toBeNull()
  })

  it('kortar långa listor till högst 400 tecken', () => {
    const moved = Array.from({ length: 40 }, (_, i) => ({ place: `Långortnamnsbyn ${i + 1}`, from: i % 2 ? 'trakt-8' : 'trakt-1', to: i % 2 ? 'trakt-3' : 'trakt-8' }))
    const text = movedMessage({ ...avesta, moved }, 'trakt-8', nameOf)!.text
    expect(text.length).toBeLessThanOrEqual(400)
    expect(text).toMatch(/med flera till område 3/)
    expect(text).toMatch(/med flera har flyttat hit från område 1/)
    expect(text.endsWith('Se alla områden på områdessidan.')).toBe(true)
  })

  it('använder namnet när området saknar nummer', () => {
    const text = movedMessage(avesta, 'trakt-8', (id) => (id === 'trakt-3' ? 'Mockfjärd och Gagnef' : nameOf(id)))!.text
    expect(text).toContain('hör Jularbo till Mockfjärd och Gagnef')
  })
})

describe('retiredMessage', () => {
  const split: AreaChange = {
    id: '2028-delning',
    date: '2028-01-01',
    publishedOn: '2027-12-01',
    moved: [],
    retired: [{ id: 'trakt-4', replacedBy: ['trakt-4-norr', 'trakt-4-soder'] }],
  }

  it('ber om nytt område när området delas', () => {
    expect(retiredMessage(split, split.retired[0], nameOf)).toEqual({
      id: 'omrade-2028-delning-trakt-4',
      title: 'Välj nytt område',
      text: 'Från 1 januari 2028 delas område 4 i område 4 norr och område 4 söder. Välj ditt nya område.',
      validFrom: '2027-12-01',
      validTo: '2028-12-31',
    })
  })

  it('har en efterföljare', () => {
    const retirement = { id: 'trakt-4', replacedBy: ['trakt-9'] }
    expect(retiredMessage(split, retirement, nameOf).text).toBe('Från 1 januari 2028 ersätts område 4 av område 9. Välj område igen.')
  })

  it('har korta titlar', () => {
    expect(retiredMessage(split, split.retired[0], nameOf).title.length).toBeLessThanOrEqual(60)
    expect(movedMessage(avesta, 'trakt-8', nameOf)!.title.length).toBeLessThanOrEqual(60)
  })
})
