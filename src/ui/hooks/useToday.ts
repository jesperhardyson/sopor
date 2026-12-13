import { useSyncExternalStore } from 'react'
import { secondsToStockholmMidnight, todayInStockholm } from '@/domain/dates'

/**
 * Lyssnar efter att dagen byts: en timer till midnatt i Stockholm, och när sidan blir synlig igen,
 * eftersom en telefon i viloläge inte kör timern. En flik eller app som står öppen över natten visar
 * annars gårdagens nästa tömning.
 */
export function subscribeToday(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  const schedule = () => {
    // En sekund efter midnatt, så att den nya dagen säkert har börjat
    timer = setTimeout(() => {
      onChange()
      schedule()
    }, (secondsToStockholmMidnight() + 1) * 1000)
  }
  schedule()
  document.addEventListener('visibilitychange', onChange)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/** Dagens datum i Stockholm, som uppdateras när dagen byts. */
export function useToday(): string {
  return useSyncExternalStore(subscribeToday, () => todayInStockholm())
}
