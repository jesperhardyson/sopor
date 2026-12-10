import type { SourceMessage } from './messages.js'

export type FractionId = 'rest' | 'mat' | 'papper' | 'plast' | 'glas' | 'metall' | 'tidningar' | 'karl'

export interface Address {
  id: string
  street: string
  locality: string
  sourceId: string
  /** Kommunens namn, t.ex. "Avesta kommun" */
  kommun: string
  /** Skiljer träffar med samma gata och ort åt, t.ex. "Byggnad 78838" i ett flerbostadshus */
  detail?: string
  /** Områdets sökord (gator, orter), som utöver namnet gör att området hittas, t.ex. "Stallgatan" */
  searchTerms?: string[]
}

export interface Area {
  id: string
  name: string
  day: string
  /** Områdets nummer eller namn, t.ex. "Område 7". Alltid med ordet område, som webben. Inte alla källor har något. */
  label?: string
  places: string[]
  otherDays: string[]
  /** Sökord (gator, orter) som utöver namnet hittar området */
  searchTerms: string[]
  /** Områdets hämtdatum, sorterade (YYYY-MM-DD) */
  dates: string[]
  /** Meddelanden om ändringar som gäller just det här området, gjorda av källans ändringsfil */
  messages?: SourceMessage[]
  /** Orter flyttar till eller från området den här dagen (YYYY-MM-DD) */
  movedOn?: string
  /** Området läggs ner. Från `publishedOn` ska användaren välja bland `replacedBy`, och från `on` har området inga hämtningar. */
  retired?: AreaRetired
}

export interface AreaRetired {
  publishedOn: string
  on: string
  replacedBy: string[]
}

export interface Bin {
  fraction: FractionId
  sizeLiters?: number
  pickupsPerYear?: number
  frequencyText?: string
}

export interface PickupEvent {
  /** Lokalt datum, YYYY-MM-DD */
  date: string
  fractions: FractionId[]
  deviation?: { originalDate?: string; reason: string }
  /** Källans egen text per fraktion, t.ex. "Fyrfack 1" för kärl med flera fraktioner */
  labels?: Partial<Record<FractionId, string>>
  /** Framräknat ur källans frekvens, inte bekräftat av källan */
  estimated?: boolean
  /** T.ex. "Infaller på julafton – kan flyttas." */
  warning?: string
}

export interface Schedule {
  bins: Bin[]
  events: PickupEvent[]
  note?: string
  updatedAt: string
  /** Sista dagen schemat gäller, när källan publicerar ett slut. Saknas när datumen räknas fram. */
  validTo?: string
}

/** Schemat för en adress under ett års giltighetsperiod. */
export interface SchedulePart extends Schedule {
  validFrom: string
  validTo: string
}
