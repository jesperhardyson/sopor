export const USER_AGENT = 'Sopor/1.0 (+https://sopor.hardyson.se)'

/** Källan svarade inte, svarade med fel eller med något annat än JSON. */
export class SourceError extends Error {
  name = 'SourceError'
  /** Ingen kontakt eller en 5xx: ett nytt försök kan lyckas. Fel innehåll blir inte bättre av att fråga igen. */
  readonly transient: boolean
  constructor(message: string, transient = false) {
    super(message)
    this.transient = transient
  }
}

/**
 * Raderna i en adresslista som går att läsa. En enstaka trasig rad ska inte ta ner sökningen, så den
 * hoppas över och loggas. Går ingen rad att läsa har källan ändrat formatet, och då kastas felet.
 * Bara för adresslistor: i ett schema betyder en saknad rad en kalender som tyst saknar tömningar.
 */
export function readRows<T>(rows: unknown[], read: (row: unknown) => T | null, unknownFormat: () => SourceError): T[] {
  const ok = rows.map(read).filter((r): r is T => r !== null)
  if (ok.length === 0 && rows.length > 0) throw unknownFormat()
  if (ok.length < rows.length) console.warn(`${unknownFormat().message}: ${rows.length - ok.length} av ${rows.length} rader hoppades över`)
  return ok
}

const noContact = (url: string, error: unknown) => new SourceError(`Ingen kontakt med ${new URL(url).host}: ${(error as Error).message}`, true)

type FetchOptions = { timeoutMs?: number; fetchFn?: typeof fetch }

/** Anropet med Sopors User-Agent. Ingen kontakt, en felkod eller fel innehållstyp ger SourceError. */
async function request(url: string, init: RequestInit, accept: string, kind: string, { timeoutMs = 3000, fetchFn = fetch }: FetchOptions): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('User-Agent', USER_AGENT)
  headers.set('Accept', accept)
  let res: Response
  try {
    res = await fetchFn(url, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    throw noContact(url, error)
  }
  if (!res.ok) throw new SourceError(`${new URL(url).host} svarade ${res.status}`, res.status >= 500)
  if (!res.headers.get('Content-Type')?.includes(accept.split('/')[1])) throw new SourceError(`${new URL(url).host} svarade inte med ${kind}`)
  return res
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, opts: FetchOptions = {}): Promise<T> {
  const res = await request(url, init, 'application/json', 'JSON', opts)
  try {
    return (await res.json()) as T
  } catch {
    throw new SourceError(`${new URL(url).host} svarade med ogiltig JSON`)
  }
}

/** En kalenderfil (ICS) som text, med samma fel som fetchJson. */
export async function fetchCalendar(url: string, opts: FetchOptions = {}): Promise<string> {
  const res = await request(url, {}, 'text/calendar', 'ICS', opts)
  try {
    return await res.text()
  } catch (error) {
    throw noContact(url, error)
  }
}

/** En webbsida som text, med samma fel som fetchJson (Miva, som bara har sitt tillstånd i sidan). */
export async function fetchHtml(url: string, opts: FetchOptions = {}): Promise<string> {
  const res = await request(url, {}, 'text/html', 'HTML', opts)
  try {
    return await res.text()
  } catch (error) {
    throw noContact(url, error)
  }
}
