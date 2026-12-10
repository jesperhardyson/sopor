import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Address, Area, Schedule } from '@/domain/types'
import { loadSaved, loadStoredSchedule, storeSchedule, upsertSaved } from '@/lib/storage'
import type { WasteProvider } from '@/providers/types'
import { ResultPage, ResultRoute } from './ResultPage'

const villa: Address = { id: 'krylbo-storgatan-12b', street: 'Storgatan 12 B', locality: 'Krylbo', sourceId: 'uppsala', kommun: 'Avesta kommun' }
const schedule: Schedule = {
  bins: [{ fraction: 'rest', sizeLiters: 190, frequencyText: 'Var 6:e vecka · onsdagar' }, { fraction: 'mat' }],
  note: 'Påminnelse: ställ ut kärlen senast 06.00 på tömningsdagen.',
  updatedAt: '2026-10-29',
  events: [
    { date: '2026-10-28', fractions: ['plast', 'mat'] },
    { date: '2026-11-11', fractions: ['rest', 'mat'] },
    { date: '2026-11-25', fractions: ['papper', 'mat'] },
    { date: '2026-12-09', fractions: ['plast', 'mat'] },
    { date: '2026-12-23', fractions: ['rest', 'mat'] },
    { date: '2027-01-07', fractions: ['papper', 'mat'], deviation: { originalDate: '2027-01-06', reason: 'trettondedag jul' } },
  ],
}

let fake: WasteProvider
let resolveSchedule: (() => void) | undefined

vi.mock('@/providers/registry', () => ({
  providerFor: () => fake,
  getAddress: (_m: string, id: string) => fake.getAddress(id),
  searchAll: async () => ({ addresses: [], failed: [] }),
  warmUpSearch: () => {},
  prefetchAddress: () => {},
  suggestAll: async () => [],
  missingKommuner: async () => [],
}))

function makeProvider(over: Partial<WasteProvider> = {}): WasteProvider {
  return {
    searchAddresses: async () => [],
    suggestAddresses: async () => [],
    getAddress: async (id) => (id === villa.id ? villa : null),
    getSchedule: (id) =>
      new Promise((resolve) => {
        resolveSchedule = () => resolve(id === villa.id ? schedule : null)
      }),
    dataUpdatedAt: async () => '2026-10-29',
    icsUrl: (id) => `/ics/avesta/${id}.ics`,
    ...over,
  }
}

function renderAt(path: string | { pathname: string; state: unknown }, today = '2026-10-30') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path=":sourceId/:addressId" element={<ResultPage today={today} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ResultPage', () => {
  beforeEach(() => {
    fake = makeProvider()
    resolveSchedule = undefined
  })

  it('har adressen i sidans titel', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => expect(document.title).toBe('Storgatan 12 B, Krylbo – Sopor'))
  })

  it('har en dela-knapp bredvid spara-knappen', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    expect(await screen.findByRole('button', { name: 'Dela' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spara' })).toBeInTheDocument()
  })

  it('visar särskiljaren under adressen', async () => {
    fake = makeProvider({ getAddress: async () => ({ ...villa, detail: 'Byggnad 81674' }) })
    renderAt('/uppsala/krylbo-storgatan-12b')
    expect(await screen.findByText('Byggnad 81674')).toBeInTheDocument()
  })

  it('visar laddning och sedan nästa tömning, lista och avvikelse', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    expect(await screen.findByText('Hämtar schemat från Uppsala Vatten…')).toBeInTheDocument()
    resolveSchedule!()

    const next = await screen.findByRole('region', { name: 'Nästa tömning' })
    expect(within(next).getByRole('heading', { name: 'Om 12 dagar' })).toBeInTheDocument()
    expect(within(next).getByText('Onsdag 11 november')).toBeInTheDocument()
    expect(within(next).getByTestId('kalenderblad')).toHaveAttribute('aria-hidden', 'true')
    expect(within(next).getByText('Restavfall')).toBeInTheDocument()
    expect(within(next).getByText('Matavfall')).toBeInTheDocument()
    expect(within(next).getByText('Påminnelse: ställ ut kärlen senast 06.00 på tömningsdagen.')).toBeInTheDocument()

    const list = screen.getByRole('region', { name: 'Kommande tömningar' })
    expect(within(list).queryByText('28')).toBeNull()
    expect(within(list).getByText('Nästa · om 12 dagar')).toBeInTheDocument()
    expect(within(list).getByText('Flyttad · helgdag')).toBeInTheDocument()
    expect(within(list).getByText('Flyttad från ons 6 jan på grund av trettondedag jul.')).toBeInTheDocument()
  })

  it('visar inte "Mina kärl", eftersom vi inte vet användarens abonnemang', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    await screen.findByRole('region', { name: 'Nästa tömning' })
    expect(screen.queryByRole('region', { name: 'Mina kärl' })).toBeNull()
    expect(screen.queryByText('190 l')).toBeNull()
  })

  it('visar ingen ruta om påminnelser som kommer snart, eftersom de inte ska byggas', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    await screen.findByRole('region', { name: 'Nästa tömning' })
    expect(screen.queryByText('Påminnelser')).toBeNull()
    expect(screen.queryByText(/e-post eller sms/)).toBeNull()
  })

  it('visar integrationerna med söktext för Homey och API-länken', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    expect(await screen.findByRole('heading', { name: 'Integrationer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kopiera söktexten' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /API-länk för utvecklare/ })).toHaveAttribute(
      'href',
      'https://sopor.hardyson.se/api/v1/adress/uppsala/krylbo-storgatan-12b',
    )
  })

  it('visar källan med länk och vem man kontaktar när något är fel', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    const source = await screen.findByRole('region', { name: 'Källa' })
    expect(within(source).getByText('Schemat kommer från')).toBeInTheDocument()
    expect(within(source).getByRole('link', { name: /Uppsala Vatten/ })).toHaveAttribute('href', 'https://www.uppsalavatten.se')
    expect(within(source).getByText(/Stämmer något inte\? Kontakta Uppsala Vatten\./)).toBeInTheDocument()
  })

  it('linjerar kalendern med kortet för nästa tömning', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    const cal = await screen.findByRole('region', { name: /November 2026/ })
    expect(cal.className).not.toMatch(/\bpt-/)
  })

  it('har månadskalender med prickar och bläddring', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    const cal = await screen.findByRole('region', { name: /November 2026/ })
    expect(within(cal).getByRole('button', { name: 'Föregående månad' })).toBeEnabled()
    expect(within(cal).getByLabelText('11 november: Restavfall, Matavfall')).toBeInTheDocument()
    expect(within(cal).getByLabelText('25 november: Pappersförpackningar, Matavfall')).toBeInTheDocument()

    await userEvent.click(within(cal).getByRole('button', { name: 'Nästa månad' }))
    const dec = screen.getByRole('region', { name: /December 2026/ })
    expect(within(dec).getByLabelText('9 december: Plastförpackningar, Matavfall')).toBeInTheDocument()
    expect(within(dec).getByLabelText('23 december: Restavfall, Matavfall')).toBeInTheDocument()

    await userEvent.click(within(dec).getByRole('button', { name: 'Nästa månad' }))
    expect(within(screen.getByRole('region', { name: /Januari 2027/ })).getByRole('button', { name: 'Nästa månad' })).toBeDisabled()
  })

  it('visar kommunen stöds inte för okänd kommun, utan e-postfält', async () => {
    renderAt('/hedemora/storgatan-12')
    expect(await screen.findByText('Den här adressen finns inte hos Sopor')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('visar hittades inte för okänd adress', async () => {
    renderAt('/uppsala/finns-inte')
    await vi.waitFor(() => resolveSchedule?.())
    expect(await screen.findByText('Vi hittade inte adressen')).toBeInTheDocument()
  })

  it('visar fel och kan försöka igen', async () => {
    let calls = 0
    fake = makeProvider({
      getSchedule: async () => {
        calls++
        if (calls === 1) throw new Error('nere')
        return schedule
      },
    })
    renderAt('/uppsala/krylbo-storgatan-12b')
    await userEvent.click(await screen.findByRole('button', { name: 'Försök igen' }))
    expect(await screen.findByRole('region', { name: 'Nästa tömning' })).toBeInTheDocument()
    expect(calls).toBe(2)
  })

  describe('när källan inte svarar', () => {
    const save = () =>
      upsertSaved({ sourceId: 'uppsala', addressId: villa.id, name: 'Hemma', street: villa.street, locality: villa.locality, savedAt: '' })

    beforeEach(() => localStorage.clear())

    it('sparar schemat för en sparad adress när det har hämtats', async () => {
      save()
      renderAt('/uppsala/krylbo-storgatan-12b')
      await vi.waitFor(() => resolveSchedule!())
      await screen.findByRole('region', { name: 'Nästa tömning' })
      await vi.waitFor(() =>
        expect(loadStoredSchedule('uppsala', villa.id)).toEqual({ address: villa, schedule, fetchedAt: '2026-10-30' }),
      )
    })

    it('visar det sparade schemat med en varning, och kan försöka igen', async () => {
      save()
      storeSchedule({ address: villa, schedule, fetchedAt: '2026-10-29' })
      let calls = 0
      fake = makeProvider({
        getAddress: async () => {
          if (calls === 0) throw new Error('nere')
          return villa
        },
        getSchedule: async () => {
          if (calls++ === 0) throw new Error('nere')
          return schedule
        },
      })
      renderAt('/uppsala/krylbo-storgatan-12b')
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Uppsala Vatten svarar inte just nu. Du ser schemat som hämtades 29 oktober.')
      expect(screen.getByRole('heading', { name: 'Storgatan 12 B', level: 1 })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Nästa tömning' })).toHaveTextContent('11 november')
      expect(screen.getByRole('button', { name: 'Lägg till i kalender' })).toBeEnabled()

      await userEvent.click(within(alert).getByRole('button', { name: 'Försök igen' }))
      await screen.findByRole('region', { name: 'Nästa tömning' })
      await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    })

    it('visar det sparade schemat direkt, utan laddning eller varning, medan källan frågas', () => {
      save()
      storeSchedule({ address: villa, schedule, fetchedAt: '2026-10-29' })
      renderAt('/uppsala/krylbo-storgatan-12b')
      expect(screen.getByRole('heading', { name: 'Storgatan 12 B', level: 1 })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Nästa tömning' })).toHaveTextContent('11 november')
      expect(screen.queryByText('Hämtar schemat från Uppsala Vatten…')).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('visar felet som förut utan sparat schema', async () => {
      fake = makeProvider({ getSchedule: async () => Promise.reject(new Error('nere')) })
      renderAt('/uppsala/krylbo-storgatan-12b')
      expect(await screen.findByText('Schemat gick inte att hämta')).toBeInTheDocument()
    })
  })

  it('visar källans besked när schemat är tomt (Stockholm: lägenheter)', async () => {
    fake = makeProvider({
      getAddress: async (id) => ({ ...villa, id, sourceId: 'stockholm', kommun: 'Stockholms kommun' }),
      getSchedule: async () => ({ bins: [], events: [], updatedAt: '2026-11-02' }),
    })
    renderAt('/stockholm/drottninggatan-50_stockholm-11121')
    expect(await screen.findByRole('heading', { name: 'I Stockholm visar Sopor bara villor och radhus' })).toBeInTheDocument()
    expect(
      screen.getByText('Bor du i lägenhet sköter fastighetsägaren sophämtningen. Fråga din hyresvärd eller bostadsrättsförening.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Inga kommande tömningar i schemat än')).toBeNull()
    // Kalenderfilen svarar 502 för ett tomt schema från en live-källa, så det finns inget att lägga till.
    expect(screen.queryByRole('button', { name: 'Lägg till i kalender' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Spara' })).toBeInTheDocument()
  })

  it('behåller kalenderknappen för en statisk källa med tomt schema, vars kalenderfil fungerar', async () => {
    fake = makeProvider({
      getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }),
      getSchedule: async () => ({ bins: [], events: [], updatedAt: '2026-11-02' }),
    })
    renderAt('/avesta/krylbo-storgatan-12b')
    expect(await screen.findByRole('heading', { name: 'Schemat för nästa år är inte publicerat än' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lägg till i kalender' })).toBeInTheDocument()
  })

  it('behåller kalenderknappen när tömningarna har passerat, eftersom kalenderfilen har dem', async () => {
    fake = makeProvider({
      getAddress: async (id) => ({ ...villa, id, sourceId: 'uppsala', kommun: 'Uppsala kommun' }),
      getSchedule: async () => schedule,
    })
    renderAt('/uppsala/storgatan-12_uppsala', '2027-03-01')
    expect(await screen.findByText('Inga kommande tömningar i schemat än')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lägg till i kalender' })).toBeInTheDocument()
  })

  it('visar ett tomt läge när alla tömningar har passerat', async () => {
    // Uppsala har inget eget besked, så det allmänna tomma läget visas.
    fake = makeProvider({
      getAddress: async (id) => ({ ...villa, id, sourceId: 'uppsala', kommun: 'Uppsala kommun' }),
      getSchedule: async () => schedule,
    })
    renderAt('/uppsala/storgatan-12_uppsala', '2027-03-01')
    expect(await screen.findByText('Inga kommande tömningar i schemat än')).toBeInTheDocument()
  })

  it('visar källans meddelande medan det gäller', async () => {
    fake = makeProvider({ getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }), getSchedule: async () => schedule })
    renderAt('/avesta/krylbo-storgatan-12b', '2026-12-20')
    expect(await screen.findByRole('button', { name: 'Lägg till i kalender' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Områdena är ändrade från 2027' })).toBeInTheDocument()
  })

  it('visar källans meddelande också när schemat inte går att hämta', async () => {
    fake = makeProvider({
      getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }),
      getSchedule: async () => {
        throw new Error('nere')
      },
    })
    renderAt('/avesta/krylbo-storgatan-12b', '2026-12-20')
    expect(await screen.findByRole('button', { name: 'Försök igen' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Områdena är ändrade från 2027' })).toBeInTheDocument()
  })

  it('visar källans meddelande medan schemat laddas', async () => {
    fake = makeProvider({ getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }) })
    renderAt('/avesta/krylbo-storgatan-12b', '2026-12-20')
    expect(await screen.findByRole('heading', { name: 'Områdena är ändrade från 2027' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lägg till i kalender' })).toBeNull()
  })

  it('visar inget meddelande innan det börjar gälla', async () => {
    fake = makeProvider({ getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }), getSchedule: async () => schedule })
    renderAt('/avesta/krylbo-storgatan-12b', '2026-10-30')
    expect(await screen.findByRole('button', { name: 'Lägg till i kalender' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Områdena är ändrade från 2027' })).toBeNull()
  })

  it('låter inte punkten före en del i underrubriken krympa, så att texten inte klipps när den bryts', async () => {
    // Raden är förskjuten lika långt som punkten är bred. Krymper punkten hamnar texten utanför kanten.
    fake = makeProvider({ getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta', locality: '', detail: 'Onsdag, jämn vecka · Område 8' }), getSchedule: async () => schedule })
    renderAt('/avesta/trakt-8')
    const detail = await screen.findByText('Onsdag, jämn vecka · Område 8')
    expect(detail.className).toContain('before:shrink-0')
  })

  it('visar Avestas besked när alla tömningar har passerat', async () => {
    renderAt('/avesta/krylbo-storgatan-12b', '2027-03-01')
    await vi.waitFor(() => resolveSchedule!())
    expect(await screen.findByRole('heading', { name: 'Schemat för nästa år är inte publicerat än' })).toBeInTheDocument()
  })

  describe('hur långt schemat gäller', () => {
    const avesta = (today: string) => {
      fake = makeProvider({
        getAddress: async (id) => ({ ...villa, id, sourceId: 'avesta' }),
        getSchedule: async () => ({ ...schedule, validTo: '2027-01-10' }),
      })
      renderAt('/avesta/krylbo-storgatan-12b', today)
    }
    const reason = 'Avesta Vatten publicerar hämtschemat ett år i taget.'

    it('står under kommande tömningar, med källans förklaring', async () => {
      avesta('2026-10-30')
      expect(await screen.findByText('Schemat gäller till 10 januari 2027.')).toBeInTheDocument()
      expect(screen.getByText(reason)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Schemat tar snart slut' })).toBeNull()
    })

    it('varnar när det är 14 dagar eller mindre kvar, utan att upprepa förklaringen', async () => {
      avesta('2026-12-27')
      expect(await screen.findByRole('heading', { name: 'Schemat tar snart slut' })).toBeInTheDocument()
      expect(screen.getByText('Nya tider visas här när Avesta Vatten och Avfall publicerar dem.')).toBeInTheDocument()
      expect(screen.getAllByText(reason)).toHaveLength(1)
    })

    it('säger att det inte finns fler hämtningar i schemat', async () => {
      avesta('2027-01-08')
      expect(
        await screen.findByRole('heading', { name: 'Inga fler hämtningar i schemat, som gäller till 10 januari 2027.' }),
      ).toBeInTheDocument()
      expect(screen.getByText(reason)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Schemat tar snart slut' })).toBeNull()
    })

    it('säger att schemat har gått ut, inte att adressen saknas', async () => {
      avesta('2027-01-12')
      expect(
        await screen.findByRole('heading', {
          name: 'Schemat gällde till 10 januari 2027, och källan har inte publicerat nästa period än.',
        }),
      ).toBeInTheDocument()
      expect(screen.queryByText(/finns inte/)).toBeNull()
    })

    it('visas inte när schemat saknar känt slut', async () => {
      renderAt('/uppsala/krylbo-storgatan-12b')
      await vi.waitFor(() => resolveSchedule!())
      expect(await screen.findByText('Kommande tömningar')).toBeInTheDocument()
      expect(screen.queryByText(/Schemat gäller till/)).toBeNull()
    })
  })

  it('visar källans telefon, e-post och kontaktsida', async () => {
    renderAt('/avesta/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    const source = await screen.findByRole('region', { name: 'Källa' })
    expect(within(source).getByRole('link', { name: /0226-64 55 00/ })).toHaveAttribute('href', 'tel:+46226645500')
    expect(within(source).getByRole('link', { name: /avestavatten@avesta\.se/ })).toHaveAttribute('href', 'mailto:avestavatten@avesta.se')
    expect(within(source).getByRole('link', { name: /Kontaktsida/ })).toHaveAttribute('href', 'https://www.avestavatten.se/support/')
  })

  it('öppnar kalenderarket och spara-arket', async () => {
    renderAt('/uppsala/krylbo-storgatan-12b')
    await vi.waitFor(() => resolveSchedule!())
    await userEvent.click(await screen.findByRole('button', { name: 'Lägg till i kalender' }))
    expect(await screen.findByRole('dialog', { name: 'Lägg till i kalender' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stäng' }))
    await userEvent.click(screen.getByRole('button', { name: 'Spara' }))
    expect(await screen.findByRole('dialog', { name: 'Spara adress' })).toBeInTheDocument()
  })

  it('hämtar adressen igen när man försöker igen', async () => {
    let addressCalls = 0
    let scheduleCalls = 0
    fake = makeProvider({
      getAddress: async () => {
        addressCalls++
        if (addressCalls === 1) throw new Error('nere')
        return villa
      },
      getSchedule: async () => {
        scheduleCalls++
        if (scheduleCalls === 1) throw new Error('nere')
        return schedule
      },
    })
    renderAt('/uppsala/krylbo-storgatan-12b')
    await userEvent.click(await screen.findByRole('button', { name: 'Försök igen' }))
    expect(await screen.findByRole('heading', { name: 'Storgatan 12 B', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Lägg till i kalender' })).toBeEnabled()
  })

  it('nollställer sparat namn när man byter adress', async () => {
    const other: Address = { id: 'avesta-storgatan-12', street: 'Storgatan 12', locality: 'Avesta', sourceId: 'uppsala', kommun: 'Avesta kommun' }
    fake = makeProvider({
      getAddress: async (id) => (id === villa.id ? villa : id === other.id ? other : null),
      getSchedule: async () => schedule,
    })
    localStorage.setItem(
      'sopor.saved.v1',
      JSON.stringify([{ sourceId: 'uppsala', addressId: villa.id, name: 'Hemma', street: villa.street, locality: villa.locality, savedAt: '' }]),
    )
    render(
      <MemoryRouter initialEntries={['/uppsala/krylbo-storgatan-12b']}>
        <Link to="/uppsala/avesta-storgatan-12">byt</Link>
        <Routes>
          <Route path=":sourceId/:addressId" element={<ResultRoute today="2026-10-30" />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: 'Sparad som Hemma' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'byt' }))
    expect(await screen.findByRole('heading', { name: 'Storgatan 12', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spara' })).toBeInTheDocument()
    localStorage.clear()
  })
})

describe('ResultPage för ett område', () => {
  const trakt7: Area = {
    id: 'trakt-7', name: 'Avesta tätort, Östanfors m.fl.', day: 'Tisdag, jämn vecka', label: 'Trakt 7',
    places: ['Avesta tätort', 'Östanfors', 'Lycka'], otherDays: ['Till exempel Stallgatan (måndag, udda vecka).'],
    searchTerms: [], dates: ['2026-11-10'],
  }
  const areaAddress: Address = {
    id: 'trakt-7', street: trakt7.name, locality: '', detail: 'Tisdag, jämn vecka · Trakt 7', sourceId: 'avesta', kommun: 'Avesta kommun',
  }
  const index = { explanation: 'Avesta Vatten publicerar sophämtningen per område, men inte vilka adresser som hör till vilket område.', help: '', areas: [trakt7] }
  const areaSchedule: Schedule = { bins: [], updatedAt: '2026-10-29', events: [{ date: '2026-11-10', fractions: ['plast', 'mat'] }] }

  function areaProvider(over: Partial<WasteProvider> = {}) {
    return makeProvider({
      getAddress: async () => areaAddress,
      getSchedule: async () => areaSchedule,
      listAreas: async () => index,
      ...over,
    })
  }

  it('länkar ett okänt id till områdeslistan', async () => {
    fake = areaProvider({ getAddress: async () => null, getSchedule: async () => null })
    renderAt('/avesta/trakt-99')
    expect(await screen.findByRole('link', { name: 'Byt område' })).toHaveAttribute('href', '/avesta/omraden')
    expect(screen.queryByRole('link', { name: 'Byt adress' })).not.toBeInTheDocument()
  })

  it('visar Byt område med länk till områdeslistan', async () => {
    fake = areaProvider()
    renderAt('/avesta/trakt-7')
    expect(await screen.findByRole('link', { name: 'Byt område' })).toHaveAttribute('href', '/avesta/omraden')
    expect(screen.queryByRole('link', { name: 'Byt adress' })).toBeNull()
  })

  it('varnar om den gamla kalendern efter ett områdesbyte, och varningen går att stänga', async () => {
    fake = areaProvider()
    renderAt({ pathname: '/avesta/trakt-7', state: { areaChanged: true } })
    expect(await screen.findByRole('heading', { name: 'Du har bytt område' })).toBeInTheDocument()
    expect(screen.getByText(/Ta bort det och lägg till det nya/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Jag förstår' }))
    expect(screen.queryByRole('heading', { name: 'Du har bytt område' })).toBeNull()
  })

  it('varnar inte om kalendern utan ett områdesbyte', async () => {
    fake = areaProvider()
    renderAt('/avesta/trakt-7')
    await screen.findByRole('link', { name: 'Byt område' })
    expect(screen.queryByRole('heading', { name: 'Du har bytt område' })).toBeNull()
  })

  it('visar varningen i kalenderarket för ett område', async () => {
    fake = areaProvider()
    renderAt('/avesta/trakt-7')
    await userEvent.click(await screen.findByRole('button', { name: 'Lägg till i kalender' }))
    expect(await screen.findByRole('heading', { name: 'Kontrollera att området stämmer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kontrollera med din senaste tömning' })).toHaveAttribute('href', '/avesta/omraden')
  })

  it('visar dag och trakt från detail utan tom ort', async () => {
    fake = areaProvider()
    renderAt('/avesta/trakt-7')
    expect(await screen.findByText('Tisdag, jämn vecka · Trakt 7')).toBeInTheDocument()
    await vi.waitFor(() => expect(document.title).toBe('Avesta tätort, Östanfors m.fl. – Sopor'))
  })

  it('förklarar att området är valt av användaren och vad som ingår', async () => {
    fake = areaProvider()
    renderAt('/avesta/trakt-7')
    expect(await screen.findByText('Du har valt området själv')).toBeInTheDocument()
    expect(screen.getByText(`${index.explanation} Jämför gärna med din senaste tömning.`)).toBeInTheDocument()
    expect(screen.getByText('Ingår i området')).toBeInTheDocument()
    expect(screen.getByText('Avesta tätort, Östanfors och Lycka.')).toBeInTheDocument()
    expect(screen.getByText('Vissa gator har en annan hämtdag')).toBeInTheDocument()
    expect(screen.getByText('Till exempel Stallgatan (måndag, udda vecka).')).toBeInTheDocument()
    expect(screen.queryByText(/beräknad/i)).toBeNull()
  })

  it('visar nästa tömning först, sedan källans meddelande och sist området ihopfällt', async () => {
    fake = areaProvider({ getSchedule: async () => ({ ...areaSchedule, events: [{ date: '2026-12-22', fractions: ['mat'] }] }) })
    renderAt('/avesta/trakt-7', '2026-12-20')
    const next = await screen.findByRole('region', { name: 'Nästa tömning' })
    const message = await screen.findByRole('heading', { name: 'Områdena är ändrade från 2027' })
    const area = await screen.findByRole('group', { name: /Om Trakt 7/ })
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(next, message)).toBe(true)
    expect(before(message, area)).toBe(true)
    expect(area).not.toHaveAttribute('open')
    await userEvent.click(within(area).getByText(/Om Trakt 7/))
    expect(area).toHaveAttribute('open')
  })

  it('utelämnar rubriken om andra hämtdagar när området saknar sådana', async () => {
    fake = areaProvider({ listAreas: async () => ({ ...index, areas: [{ ...trakt7, otherDays: [] }] }) })
    renderAt('/avesta/trakt-7')
    expect(await screen.findByText('Ingår i området')).toBeInTheDocument()
    expect(screen.queryByText('Vissa gator har en annan hämtdag')).toBeNull()
  })

  it('visar schemat utan rutan när områdena inte går att hämta', async () => {
    fake = areaProvider({ listAreas: async () => { throw new Error('nere') } })
    renderAt('/avesta/trakt-7')
    expect(await screen.findByRole('button', { name: 'Lägg till i kalender' })).toBeEnabled()
    expect(screen.queryByText('Du har valt området själv')).toBeNull()
  })

  it('hämtar inte områden för vanliga adresser', async () => {
    const listAreas = vi.fn(async () => index)
    fake = makeProvider({ getSchedule: async () => schedule, listAreas })
    renderAt('/uppsala/krylbo-storgatan-12b')
    expect(await screen.findByRole('link', { name: 'Byt adress' })).toHaveAttribute('href', '/')
    expect(listAreas).not.toHaveBeenCalled()
  })

  describe('när området ändras', () => {
    const replaced = (id: string, label: string, name: string): Area => ({ ...trakt7, id, label, name, otherDays: [], dates: [] })
    const retiredMessage = {
      id: 'omrade-2028-trakt-7', title: 'Välj nytt område', text: 'Från 1 januari 2028 delas område 7 i område 9 och område 10. Välj ditt nya område.',
      validFrom: '2027-12-01', validTo: '2028-12-31',
    }
    const retired = { publishedOn: '2027-12-01', on: '2028-01-01', replacedBy: ['trakt-9', 'trakt-10'] }
    const changed = {
      ...index,
      areas: [
        { ...trakt7, retired, messages: [retiredMessage] },
        { ...trakt7, id: 'trakt-6', label: 'Område 6', retired: { ...retired, replacedBy: ['trakt-10'] } },
        replaced('trakt-9', 'Område 9', 'Avesta norr'),
        replaced('trakt-10', 'Område 10', 'Avesta söder'),
      ],
    }
    const lastBefore: Schedule = { ...areaSchedule, events: [{ date: '2027-12-28', fractions: ['mat'] }] }

    function renderRoute(path: string, today: string) {
      render(
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path=":sourceId/:addressId" element={<ResultRoute today={today} />} />
          </Routes>
        </MemoryRouter>,
      )
    }

    it('visar områdets meddelande efter källans', async () => {
      const moved = { ...retiredMessage, id: 'omrade-2027-trakt-7', title: 'Orter har flyttat', validFrom: '2026-12-10', validTo: '2027-03-31' }
      fake = areaProvider({ listAreas: async () => ({ ...index, areas: [{ ...trakt7, movedOn: '2027-01-01', messages: [moved] }] }) })
      renderAt('/avesta/trakt-7', '2026-12-20')
      const source = await screen.findByRole('heading', { name: 'Områdena är ändrade från 2027' })
      const area = await screen.findByRole('heading', { name: 'Orter har flyttat' })
      expect(Boolean(source.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    })

    it('visar områdets meddelande också när schemat inte går att hämta', async () => {
      const moved = { ...retiredMessage, id: 'omrade-2027-trakt-7', title: 'Orter har flyttat', validFrom: '2026-12-10', validTo: '2027-03-31' }
      fake = areaProvider({
        listAreas: async () => ({ ...index, areas: [{ ...trakt7, movedOn: '2027-01-01', messages: [moved] }] }),
        getSchedule: async () => { throw new Error('nere') },
      })
      renderAt('/avesta/trakt-7', '2026-12-20')
      expect(await screen.findByRole('heading', { name: 'Orter har flyttat' })).toBeInTheDocument()
    })

    it('ber om ett nytt område och listar efterföljarna före bytet', async () => {
      fake = areaProvider({ listAreas: async () => changed, getSchedule: async () => lastBefore })
      renderAt('/avesta/trakt-7', '2027-12-10')
      expect(await screen.findByRole('heading', { name: 'Välj nytt område' })).toBeInTheDocument()
      expect(screen.getByText(retiredMessage.text)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Område 9/ })).toHaveAttribute('href', '/avesta/trakt-9')
      expect(screen.getByRole('link', { name: /Område 10/ })).toHaveAttribute('href', '/avesta/trakt-10')
      expect(screen.getByRole('region', { name: 'Nästa tömning' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Schemat tar snart slut' })).toBeNull()
    })

    it('säger när ett område som ersätter flera börjar, före bytet', async () => {
      fake = areaProvider({ listAreas: async () => changed, getSchedule: async () => lastBefore })
      renderAt('/avesta/trakt-7', '2027-12-10')
      expect(
        await screen.findByText(
          'Område 10 har hämtningar från 1 januari 2028. Byt på eller efter den dagen, eller behåll kalendern för det gamla området till dess.',
        ),
      ).toBeInTheDocument()
      expect(screen.queryByText(/Område 9 har hämtningar/)).toBeNull()
    })

    it('visar meddelandet och efterföljarna i stället för ett tomt schema efter bytet', async () => {
      fake = areaProvider({ listAreas: async () => changed, getSchedule: async () => lastBefore })
      renderAt('/avesta/trakt-7', '2028-01-02')
      expect(await screen.findByRole('heading', { name: 'Välj nytt område' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Område 9/ })).toBeInTheDocument()
      expect(screen.queryByText('Inga kommande tömningar i schemat än')).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Schemat tar snart slut' })).toBeNull()
      expect(screen.queryByText(/har hämtningar från/)).toBeNull()
    })

    it('byter det sparade området och påminner om kalendern', async () => {
      upsertSaved({ sourceId: 'avesta', addressId: 'trakt-7', name: 'Hemma', street: trakt7.name, locality: '', savedAt: '' })
      upsertSaved({ sourceId: 'avesta', addressId: 'trakt-9', name: 'Avesta norr', street: 'Avesta norr', locality: '', savedAt: '' })
      fake = areaProvider({ listAreas: async () => changed, getSchedule: async () => lastBefore })
      renderRoute('/avesta/trakt-7', '2027-12-10')
      await userEvent.click(await screen.findByRole('link', { name: /Område 9/ }))
      expect(await screen.findByRole('heading', { name: 'Du har bytt område' })).toBeInTheDocument()
      expect(loadSaved().filter((a) => a.sourceId === 'avesta').map((a) => [a.addressId, a.name])).toEqual([['trakt-9', 'Hemma']])
    })

    it('fungerar utan lagring', async () => {
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('nej') })
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('nej') })
      try {
        fake = areaProvider({ listAreas: async () => changed, getSchedule: async () => lastBefore })
        renderRoute('/avesta/trakt-7', '2027-12-10')
        await userEvent.click(await screen.findByRole('link', { name: /Område 9/ }))
        expect(await screen.findByRole('heading', { name: 'Du har bytt område' })).toBeInTheDocument()
      } finally {
        get.mockRestore()
        set.mockRestore()
      }
    })
  })
})
