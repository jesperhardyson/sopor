import { describe, expect, it } from 'vitest'
import type { KommunPage } from './kommun-pages'
import { buildKallor } from './kallor'

const page = (name: string, slug: string, sources: KommunPage['sources']): KommunPage => ({
  code: slug,
  name,
  slug,
  covered: sources.length > 0,
  sources,
  orter: [],
})

const june = { name: 'June Avfall & Miljö', url: 'https://www.juneavfall.se' }
const uppsala = { name: 'Uppsala Vatten', url: 'https://www.uppsalavatten.se' }

describe('buildKallor', () => {
  it('ger en källa per namn och webbplats med kommunerna den täcker, i bokstavsordning', () => {
    const pages = [
      page('Habo kommun', 'habo-kommun', [june]),
      page('Göteborgs kommun', 'goteborgs-kommun', []),
      page('Jönköpings kommun', 'jonkopings-kommun', [june]),
      page('Uppsala kommun', 'uppsala-kommun', [uppsala]),
    ]
    expect(buildKallor(pages)).toEqual([
      { ...june, kommuner: [{ name: 'Habo kommun', slug: 'habo-kommun' }, { name: 'Jönköpings kommun', slug: 'jonkopings-kommun' }] },
      { ...uppsala, kommuner: [{ name: 'Uppsala kommun', slug: 'uppsala-kommun' }] },
    ])
  })

  it('håller isär källor med olika namn på samma webbplats', () => {
    const kallor = buildKallor([
      page('Falkenbergs kommun', 'falkenbergs-kommun', [{ name: 'VIVAB Falkenberg', url: 'https://vivab.se' }]),
      page('Varbergs kommun', 'varbergs-kommun', [{ name: 'VIVAB Varberg', url: 'https://vivab.se' }]),
    ])
    expect(kallor.map((k) => [k.name, k.kommuner.map((x) => x.name)])).toEqual([
      ['VIVAB Falkenberg', ['Falkenbergs kommun']],
      ['VIVAB Varberg', ['Varbergs kommun']],
    ])
  })

  it('tar med en kommun under varje källa när den har flera', () => {
    const kallor = buildKallor([page('Uppsala kommun', 'uppsala-kommun', [uppsala, june])])
    expect(kallor.map((k) => k.name)).toEqual(['June Avfall & Miljö', 'Uppsala Vatten'])
    expect(kallor.every((k) => k.kommuner.length === 1)).toBe(true)
  })
})
