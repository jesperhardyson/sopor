import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Kalla } from '@/data/kallor'
import { KallorContent } from './KallorContent'

const kallor: Kalla[] = [
  {
    name: 'June Avfall & Miljö',
    url: 'https://www.juneavfall.se',
    kommuner: [
      { name: 'Habo kommun', slug: 'habo-kommun' },
      { name: 'Jönköpings kommun', slug: 'jonkopings-kommun' },
    ],
  },
  { name: 'Uppsala Vatten', url: 'https://www.uppsalavatten.se', kommuner: [{ name: 'Uppsala kommun', slug: 'uppsala-kommun' }] },
]

const show = () => render(<MemoryRouter><KallorContent kallor={kallor} /></MemoryRouter>)

describe('KallorContent', () => {
  it('säger att Sopor är inofficiell och inte företräder någon kommun eller myndighet', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Varifrån kommer schemana?' })).toBeInTheDocument()
    expect(screen.getByText(/inte någon kommun, myndighet eller något avfallsbolag/)).toBeInTheDocument()
    expect(screen.getByText(/appen Sophämtning/)).toBeInTheDocument()
  })

  it('länkar till varje källas egen webbplats och räknar källorna', () => {
    show()
    expect(screen.getByRole('heading', { name: 'Källor (2)' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'June Avfall & Miljö' })).toHaveAttribute('href', 'https://www.juneavfall.se')
    expect(screen.getByRole('link', { name: 'Uppsala Vatten' })).toHaveAttribute('href', 'https://www.uppsalavatten.se')
  })

  it('visar webbadressen som text, så att den syns även utan att man klickar', () => {
    show()
    expect(screen.getByText('www.juneavfall.se')).toBeInTheDocument()
  })

  it('listar kommunerna under källan, med länk till kommunsidan', () => {
    show()
    const june = screen.getByRole('listitem', { name: 'June Avfall & Miljö' })
    expect(within(june).getByRole('link', { name: 'Jönköpings kommun' })).toHaveAttribute('href', '/kommuner/jonkopings-kommun')
    expect(within(june).queryByRole('link', { name: 'Uppsala kommun' })).not.toBeInTheDocument()
  })
})
