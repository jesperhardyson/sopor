import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readAreaChanges, readYears } from '../../scripts/build-data'
import { getSource } from '../sources'
import { buildMunicipality, type AreasFile } from './static-format'

const files = readdirSync('data', { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('omraden.json'))
  .map((f) => ({ file: f, data: JSON.parse(readFileSync(`data/${f}`, 'utf8')) as AreasFile }))

describe('områdesfilerna', () => {
  it('kallar etiketten område, som webben och API:t gör', () => {
    for (const { file, data } of files) {
      for (const a of data.areas) if (a.label !== undefined) expect(a.label, `${file}: ${a.id}`).toMatch(/^Område \S+$/)
    }
  })

  it('behåller Avestas id och låter Avestas eget ord trakt gå att söka på', () => {
    const avesta = files.find((f) => f.file.startsWith('avesta'))!.data.areas
    expect(avesta.length).toBeGreaterThan(0)
    for (const a of avesta) {
      const n = a.id.replace('trakt-', '')
      expect(a.id).toMatch(/^trakt-\d+$/)
      expect(a.searchTerms).toContain(`trakt ${n}`)
    }
  })
})

describe('Avestas ändrade områden 2027', () => {
  const avesta = getSource('avesta')!
  const { areas } = buildMunicipality(readYears('data/avesta'), avesta, readAreaChanges('data/avesta'))
  const textOf = (id: string) => areas!.areas.find((a) => a.id === id)!.messages?.map((m) => m.text).join(' ') ?? ''

  it('säger till område 8 att Jularbo har flyttat till område 3, och att Baggbo har flyttat hit', () => {
    expect(textOf('trakt-8')).toMatch(/Jularbo.*till område 3/)
    expect(textOf('trakt-8')).toMatch(/Baggbo.*har flyttat hit från område 1/)
  })

  it('säger till område 3 att orter har flyttat hit från område 8', () => {
    expect(textOf('trakt-3')).toContain('från område 8')
  })

  it('lämnar områden utan flyttar i fred', () => {
    expect(areas!.areas.find((a) => a.id === 'trakt-5')!.messages).toBeUndefined()
  })

  it('håller texterna inom 400 tecken', () => {
    for (const a of areas!.areas) for (const m of a.messages ?? []) expect(m.text.length, a.id).toBeLessThanOrEqual(400)
  })
})
