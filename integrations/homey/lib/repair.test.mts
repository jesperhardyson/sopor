import { describe, expect, it, vi } from 'vitest'
import type { SoporSchedule } from './api.mjs'
import { repairHandlers, type RepairDevice } from './repair.mjs'

const norr = { id: 'trakt-11', name: 'Avesta norr', label: 'Område 4 norr', day: 'Måndag, jämn vecka', url: 'https://x/norr' }
const soder = { id: 'trakt-12', name: 'Avesta söder', label: null, day: 'Tisdag', url: 'https://x/soder' }
const schedule = {
  address: { id: 'trakt-4', street: 'Krylbo', locality: '', kommun: 'Avesta kommun', source: 'avesta', detail: 'Torsdag, udda vecka · Område 4' },
  events: [],
  fractions: {},
  area: { retiredOn: '2028-01-01', replacedBy: [norr, soder] },
} as unknown as SoporSchedule

function device(name: string): RepairDevice & { [k: string]: ReturnType<typeof vi.fn> } {
  return {
    storedSchedule: schedule,
    getName: vi.fn(() => name),
    setStoreValue: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
  } as never
}

describe('repairHandlers', () => {
  it('listar efterföljarna med namn, nummer och hämtdag', async () => {
    expect(await repairHandlers(device('x')).successors()).toEqual([
      { id: 'trakt-11', name: 'Avesta norr', description: 'Område 4 norr · Måndag, jämn vecka' },
      { id: 'trakt-12', name: 'Avesta söder', description: 'Tisdag' },
    ])
  })

  it('sparar efterföljarens url, hämtar schemat på nytt och ber om nytt namn när standardnamnet är kvar', async () => {
    const d = device('Krylbo, Avesta kommun – Torsdag, udda vecka · Område 4')
    expect(await repairHandlers(d).choose('trakt-11')).toEqual({ rename: true })
    expect(d.setStoreValue).toHaveBeenCalledWith('url', 'https://x/norr')
    expect(d.refresh).toHaveBeenCalled()
    expect(d.setStoreValue.mock.invocationCallOrder[0]).toBeLessThan(d.refresh.mock.invocationCallOrder[0])
  })

  it('behåller ett namn som användaren har valt', async () => {
    const d = device('Hemma')
    expect(await repairHandlers(d).choose('trakt-12')).toEqual({ rename: false })
    expect(d.setStoreValue).toHaveBeenCalledWith('url', 'https://x/soder')
  })

  it('vägrar ett område som inte ersätter det gamla', async () => {
    const d = device('Hemma')
    await expect(repairHandlers(d).choose('trakt-99')).rejects.toThrow()
    expect(d.setStoreValue).not.toHaveBeenCalled()
  })
})
