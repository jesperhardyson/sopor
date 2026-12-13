import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToday } from './useToday'

describe('useToday', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('byter datum vid midnatt i Stockholm', () => {
    vi.setSystemTime(new Date('2026-12-13T22:59:50Z')) // 23:59:50 i Stockholm
    const { result } = renderHook(() => useToday())
    expect(result.current).toBe('2026-12-13')
    act(() => vi.advanceTimersByTime(20_000))
    expect(result.current).toBe('2026-12-14')
  })

  it('läser datumet igen när sidan blir synlig, efter att timern sovit', () => {
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'))
    const { result } = renderHook(() => useToday())
    // En telefon i viloläge kör inte timern, men klockan går
    vi.setSystemTime(new Date('2026-12-14T07:00:00Z'))
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current).toBe('2026-12-14')
  })
})
