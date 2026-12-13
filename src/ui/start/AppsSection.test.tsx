import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppsSection } from './AppsSection'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'

const cards = () => screen.getAllByRole('article').map((a) => within(a).getByRole('heading').textContent)

describe('AppsSection', () => {
  it('har rubriken Sophämtning i mobilen', () => {
    render(<AppsSection userAgent={MAC} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Sophämtning i mobilen' })).toBeInTheDocument()
  })

  it('länkar iPhone-kortet till App Store', () => {
    render(<AppsSection userAgent={MAC} />)
    const iphone = screen.getByRole('article', { name: 'iPhone' })
    expect(within(iphone).getByRole('link', { name: /Hämta i App Store/ })).toHaveAttribute('href', 'https://apps.apple.com/se/app/id6831675033')
    expect(within(iphone).queryByText('Testversion')).not.toBeInTheDocument()
  })

  it('märker Android-kortet som testversion och länkar till sidan för testare', () => {
    render(<AppsSection userAgent={MAC} />)
    const android = screen.getByRole('article', { name: 'Android' })
    expect(within(android).getByText('Testversion')).toBeInTheDocument()
    expect(within(android).getByText('Var med i två veckor, så når appen Google Play')).toBeInTheDocument()
    expect(within(android).getByRole('link', { name: /Bli testare/ })).toHaveAttribute('href', '/android')
  })

  it('visar iPhone först på datorn och på en iPhone', () => {
    render(<AppsSection userAgent={MAC} />)
    expect(cards()).toEqual(['iPhone', 'Android'])
  })

  it('visar Android först på en Android-telefon', () => {
    render(<AppsSection userAgent={ANDROID} />)
    expect(cards()).toEqual(['Android', 'iPhone'])
  })

  it('visar iPhone först på en iPhone', () => {
    render(<AppsSection userAgent={IPHONE} />)
    expect(cards()).toEqual(['iPhone', 'Android'])
  })
})
