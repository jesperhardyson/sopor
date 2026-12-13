import { beforeEach, describe, expect, it, vi } from 'vitest'

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

// Modulen sparar svaren, så varje test får en ny instans.
const fresh = async () => {
  vi.resetModules()
  return import('./places')
}

describe('ortfilerna', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('hämtar orter.json igen efter ett misslyckande, men inte efter ett lyckat svar', async () => {
    const { loadPlaces } = await fresh()
    const fetchFn = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(json({ uppsala: { Uppsala: 'Uppsala kommun' } }))
    expect(await loadPlaces(fetchFn)).toEqual({})
    expect(await loadPlaces(fetchFn)).toEqual({ uppsala: { Uppsala: 'Uppsala kommun' } })
    await loadPlaces(fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('hämtar sverige.json igen efter ett misslyckande, men inte efter ett lyckat svar', async () => {
    const { loadSwedenPlaces } = await fresh()
    const fetchFn = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValue(json({ orter: {} }))
    expect(await loadSwedenPlaces(fetchFn)).toBeNull()
    expect(await loadSwedenPlaces(fetchFn)).toEqual({ orter: {} })
    await loadSwedenPlaces(fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })
})
