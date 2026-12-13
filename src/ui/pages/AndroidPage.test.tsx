import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AndroidPage } from './AndroidPage'

function setup() {
  render(
    <MemoryRouter initialEntries={['/android']}>
      <AndroidPage />
    </MemoryRouter>,
  )
}

describe('AndroidPage', () => {
  it('har rubrik och sidtitel', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Sophämtning för Android' })).toBeInTheDocument()
    expect(document.title).toBe('Sophämtning för Android – Sopor')
  })

  it('går igenom de tre stegen i rätt ordning, med en länk vardera', () => {
    setup()
    const steps = screen.getByRole('list', { name: 'Så blir du testare' })
    const items = within(steps).getAllByRole('listitem')
    expect(items.map((li) => within(li).getByRole('heading').textContent)).toEqual([
      'Gå med i testgruppen',
      'Bli testare',
      'Installera appen',
    ])
    expect(within(items[0]).getByRole('link', { name: /Gå med i gruppen/ })).toHaveAttribute('href', 'https://groups.google.com/g/sophmtning-testare')
    expect(within(items[1]).getByRole('link', { name: /Bli testare/ })).toHaveAttribute('href', 'https://play.google.com/apps/testing/se.hardyson.sophamtning')
    expect(within(items[2]).getByRole('link', { name: /Öppna Play Butik/ })).toHaveAttribute(
      'href',
      'https://play.google.com/store/apps/details?id=se.hardyson.sophamtning',
    )
  })

  it('förklarar varför testet är två veckor och att det behövs ett Google-konto', () => {
    setup()
    expect(screen.getByRole('heading', { level: 2, name: 'Varför två veckor?' })).toBeInTheDocument()
    expect(screen.getByText(/minst 12 personer har testat den i 14 dagar i följd/)).toBeInTheDocument()
    expect(screen.getByText(/Du behöver ett Google-konto/)).toBeInTheDocument()
  })

  it('har en e-postlänk för synpunkter', () => {
    setup()
    expect(screen.getByRole('link', { name: /Skriv till oss/ })).toHaveAttribute('href', 'mailto:support@hardyson.se')
  })
})
