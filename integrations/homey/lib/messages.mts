import type { SoporMessage, SoporSchedule, SoporSuccessor } from './api.mjs'

/** Områdets egna meddelanden, från källans ändringsfil. */
const AREA_MESSAGE_PREFIX = 'omrade-'

/** Källans meddelanden som gäller i dag. Svaret kan vara sex timmar gammalt, så datumen kontrolleras här. */
export function activeMessages(schedule: SoporSchedule, today: string): SoporMessage[] {
  return (schedule.messages ?? []).filter((m) => m.validFrom <= today && today <= m.validTo)
}

/**
 * Meddelanden som gäller i dag och som enheten inte sett förut. `seen` är nycklarna `<källa>/<id>` som
 * redan skickats till flödena. Den nya listan har de gamla och de nya, så att varje meddelande går en gång.
 */
export function newMessages(schedule: SoporSchedule, today: string, seen: string[]): { fresh: SoporMessage[]; seen: string[] } {
  const key = (m: SoporMessage) => `${schedule.address.source}/${m.id}`
  const fresh = activeMessages(schedule, today).filter((m) => !seen.includes(key(m)))
  return { fresh, seen: [...seen, ...fresh.map(key)] }
}

/** Områdena som ersätter det valda när det läggs ner. Tom lista för adresser och svar från ett äldre API. */
export function successors(schedule: SoporSchedule): SoporSuccessor[] {
  return schedule.area?.replacedBy ?? []
}

/**
 * Texten för enhetens varning, eller null när inget meddelande gäller. `retired` är uppmaningen att välja nytt
 * område. Den ersätter områdets eget meddelande, som säger samma sak.
 */
export function warningText(messages: SoporMessage[], retired: string | null = null): string | null {
  const lines = messages.filter((m) => !(retired && m.id.startsWith(AREA_MESSAGE_PREFIX))).map((m) => `${m.title}: ${m.text}`)
  return retired || lines.length ? [...(retired ? [retired] : []), ...lines].join('\n') : null
}
