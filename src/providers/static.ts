import type { AddressIndexFile, AreasIndexFile, ScheduleFile } from '@/data/static-format'
import { todayInStockholm } from '@/domain/dates'
import { mergeParts } from '@/domain/schedule'
import { searchAddresses, suggest } from '@/domain/search'
import type { Address } from '@/domain/types'
import type { Source } from '@/sources'
import { icsPath } from './ics-path'
import type { WasteProvider } from './types'

interface LoadedIndex {
  updatedAt: string
  addresses: Address[]
  refs: Map<string, string[]>
  /** Områden som läggs ner, med dagen de försvinner ur sökningen */
  retiredOn: Map<string, string>
}

/** Läser filerna som scripts/build-data.ts genererar till public/. */
export function createStaticProvider(
  source: Source,
  fetchFn: typeof fetch = (...args) => fetch(...args),
  today: () => string = todayInStockholm,
): WasteProvider {
  const base = `/data/${source.id}`
  let indexPromise: Promise<LoadedIndex> | undefined
  let areasPromise: Promise<AreasIndexFile> | undefined
  const scheduleFiles = new Map<string, Promise<ScheduleFile>>()

  async function getJson<T>(url: string): Promise<T> {
    const res = await fetchFn(url)
    if (!res.ok) throw new Error(`Kunde inte hämta ${url} (${res.status})`)
    return res.json() as Promise<T>
  }

  function loadIndex(): Promise<LoadedIndex> {
    // Indexet delas mellan anrop och avbryts därför inte av enskilda signaler.
    indexPromise ??= getJson<AddressIndexFile>(`${base}/addresses.json`).then(
      (file) => ({
        updatedAt: file.updatedAt,
        addresses: file.addresses.map(([id, street, locality, , area]) => {
          const { retiredOn: _, ...rest } = area ?? {}
          return { id, street, locality, sourceId: source.id, kommun: source.kommuner[0]?.name ?? source.name, ...rest }
        }),
        refs: new Map(file.addresses.map(([id, , , refs]) => [id, refs])),
        retiredOn: new Map(file.addresses.flatMap(([id, , , , area]) => (area?.retiredOn ? [[id, area.retiredOn]] : []))),
      }),
      (error: unknown) => {
        indexPromise = undefined
        throw error
      },
    )
    return indexPromise
  }

  /** Delas mellan anrop (t.ex. en förhämtning och sidan), så den avbryts inte heller av enskilda signaler. */
  function loadScheduleFile(ref: string): Promise<ScheduleFile> {
    let file = scheduleFiles.get(ref)
    if (!file) {
      file = getJson<ScheduleFile>(`${base}/schedules/${encodeURIComponent(ref)}.json`)
      file.catch(() => scheduleFiles.delete(ref))
      scheduleFiles.set(ref, file)
    }
    return file
  }

  /** Ett nedlagt område går inte att söka fram från bytesdagen, men resultatsidan hittar det fortfarande. */
  async function searchable(): Promise<Address[]> {
    const { addresses, retiredOn } = await loadIndex()
    if (retiredOn.size === 0) return addresses
    const day = today()
    return addresses.filter((a) => (retiredOn.get(a.id) ?? '9999-12-31') > day)
  }

  return {
    async searchAddresses(query, _signal, mode) {
      return searchAddresses(query, await searchable(), undefined, mode)
    },
    async suggestAddresses(query) {
      return suggest(query, await searchable())
    },
    async getAddress(addressId) {
      return (await loadIndex()).addresses.find((a) => a.id === addressId) ?? null
    },
    async getSchedule(addressId) {
      const refs = (await loadIndex()).refs.get(addressId)
      if (!refs) return null
      return mergeParts(await Promise.all(refs.map(loadScheduleFile)))
    },
    async dataUpdatedAt() {
      return (await loadIndex()).updatedAt || null
    },
    listAreas() {
      areasPromise ??= getJson<AreasIndexFile>(`${base}/omraden.json`).catch((error: unknown) => {
        areasPromise = undefined
        throw error
      })
      return areasPromise
    },
    icsUrl(addressId, reminder) {
      return icsPath(source.id, addressId, reminder)
    },
  }
}
