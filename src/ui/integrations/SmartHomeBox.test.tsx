import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Address } from '@/domain/types'
import { homeySearchText } from '@/lib/homey'
import { SmartHomeBox } from './SmartHomeBox'

const address: Address = {
  id: 'östra-ågatan-13_uppsala-4001005',
  street: 'Östra Ågatan 13',
  locality: 'Uppsala',
  sourceId: 'uppsala',
  kommun: 'Uppsala kommun',
}
const apiUrl = 'https://sopor.hardyson.se/api/v1/adress/uppsala/%C3%B6stra-%C3%A5gatan-13_uppsala-4001005'

describe('homeySearchText', () => {
  it('är "gata, ort", som appen förstår', () => {
    expect(homeySearchText(address)).toBe('Östra Ågatan 13, Uppsala')
  })

  it('tar kommunen när orten saknas', () => {
    expect(homeySearchText({ ...address, locality: '' })).toBe('Östra Ågatan 13, Uppsala kommun')
  })
})

describe('SmartHomeBox för ett område', () => {
  const area: Address = {
    id: 'trakt-7',
    street: 'Avesta tätort, Östanfors m.fl.',
    locality: '',
    detail: 'Tisdag, jämn vecka · Trakt 7',
    sourceId: 'avesta',
    kommun: 'Avesta kommun',
  }

  it('söker på första delen av namnet, eftersom appen läser allt efter kommatecknet som plats', () => {
    expect(homeySearchText(area, true)).toBe('Avesta tätort, Avesta kommun')
  })

  it('pratar om området och inte adressen', () => {
    render(<SmartHomeBox address={area} />)
    expect(screen.getByText('Avesta tätort, Avesta kommun')).toBeInTheDocument()
    expect(screen.getByText('Sök på det här området i appen Sophämtning:')).toBeInTheDocument()
    expect(screen.getByText('Sök på samma område när du lägger till Sophämtning.')).toBeInTheDocument()
  })
})

describe('SmartHomeBox', () => {
  it('visar Homey och Home Assistant med länkar', () => {
    render(<SmartHomeBox address={address} />)
    expect(screen.getByRole('heading', { name: 'Påminnelse' })).toBeInTheDocument()
    // Homey och Android-appen är båda testversioner
    expect(screen.getAllByText('Testversion')).toHaveLength(2)
    expect(screen.queryByText('Kommer snart')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Installera Sophämtning i Homey/ })).toHaveAttribute('href', 'https://homey.app/a/se.hardyson.sopor/test/')
    expect(screen.getByRole('link', { name: /Installera Sophämtning i Home Assistant/ })).toHaveAttribute(
      'href',
      'https://my.home-assistant.io/redirect/hacs_repository/?owner=jesperhardyson&repository=sopor-home-assistant&category=integration',
    )
    expect(screen.getByText('Sök på den här adressen i appen Sophämtning:')).toBeInTheDocument()
    expect(screen.getByText('Sök på samma adress när du lägger till Sophämtning.')).toBeInTheDocument()
    expect(screen.getByText('Östra Ågatan 13, Uppsala')).toBeInTheDocument()
  })

  it('kopierar söktexten för Homey', async () => {
    const user = userEvent.setup()
    render(<SmartHomeBox address={address} />)
    await user.click(screen.getByRole('button', { name: 'Kopiera söktexten' }))
    expect(await navigator.clipboard.readText()).toBe('Östra Ågatan 13, Uppsala')
  })

  it('kopierar API-länken för utvecklare', async () => {
    const user = userEvent.setup()
    render(<SmartHomeBox address={address} origin="https://sopor.hardyson.se" />)
    await user.click(screen.getByRole('button', { name: 'Kopiera API-länken' }))
    expect(await navigator.clipboard.readText()).toBe(apiUrl)
    expect(screen.getByRole('link', { name: /API-länk för utvecklare/ })).toHaveAttribute('href', apiUrl)
  })
})

describe('SmartHomeBox och appen', () => {
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile'
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile'
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'

  it('heter Påminnelse', () => {
    render(<SmartHomeBox address={address} userAgent={MAC} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Påminnelse' })).toBeInTheDocument()
    expect(screen.getByText('Få veta kvällen innan, i appen, i Homey eller i Home Assistant.')).toBeInTheDocument()
  })

  it('visar bara Android-appen på en Android-telefon', () => {
    render(<SmartHomeBox address={address} userAgent={ANDROID} />)
    expect(screen.getByRole('link', { name: 'Bli testare i appen Sophämtning för Android' })).toHaveAttribute('href', '/android')
    expect(screen.queryByRole('link', { name: /App Store/ })).not.toBeInTheDocument()
  })

  it('visar bara iPhone-appen på en iPhone', () => {
    render(<SmartHomeBox address={address} userAgent={IPHONE} />)
    expect(screen.getByRole('link', { name: 'Hämta Sophämtning i App Store' })).toHaveAttribute('href', 'https://apps.apple.com/se/app/id6831675033')
    expect(screen.queryByRole('link', { name: /Android/ })).not.toBeInTheDocument()
  })

  it('visar båda apparna på datorn', () => {
    render(<SmartHomeBox address={address} userAgent={MAC} />)
    expect(screen.getByRole('link', { name: 'Hämta Sophämtning i App Store' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bli testare i appen Sophämtning för Android' })).toBeInTheDocument()
  })
})
