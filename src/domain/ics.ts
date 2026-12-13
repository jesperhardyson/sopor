import { streetAndLocality } from './address.js'
import { addDays, formatLong } from './dates.js'
import { FRACTIONS, sortFractions } from './fractions.js'
import { messagesOn, type SourceMessage } from './messages.js'
import { DEFAULT_REMINDER, REMINDERS, type ReminderId } from './reminders.js'
import type { Address, PickupEvent, Schedule } from './types.js'

export const DISCLAIMER = 'Inofficiell tjänst. Vid avvikelser gäller kommunens information.'
export const ESTIMATE_NOTE = 'Beräknat datum – helgdagar kan flytta tömningen. Kolla kommunens besked.'

/** UID får aldrig innehålla kontrolltecken: en radbrytning där skulle bli en egen rad i filen. */
function uidPart(value: string): string {
  return value.replace(/\p{Cc}/gu, '')
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Viker en rad till högst 75 oktetter per rad utan att dela UTF-8-tecken. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    const limit = parts.length === 0 ? 75 : 74 // fortsättningsrader börjar med ett mellanslag
    if (bytes + size > limit) {
      parts.push(current)
      current = ''
      bytes = 0
    }
    current += char
    bytes += size
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const compact = (date: string) => date.replaceAll('-', '')

export function deviationText(event: PickupEvent): string | undefined {
  const deviation = event.deviation
  if (!deviation) return undefined
  if (!deviation.originalDate) return `Avvikelse: ${deviation.reason}.`
  const { weekday, day, month } = formatLong(deviation.originalDate)
  return `Flyttad från ${weekday} ${day} ${month} (${deviation.reason}).`
}

const CHECK_AREA = ' – kontrollera ditt område'

export function buildIcs(input: {
  address: Address
  kommunName: string
  schedule: Schedule
  host?: string
  /** Vad vi inte vet om schemat gäller, när användaren valt område själv */
  notice?: string
  /** Källans meddelanden. Står i tömningar vars datum ligger inom meddelandets period. */
  messages?: SourceMessage[]
  reminder?: ReminderId
  /** Området läggs ner: en händelse på bytesdagen ber prenumeranten välja nytt område. */
  chooseAgain?: { date: string; text: string; url: string }
  /**
   * Orter har flyttat till eller från området från det här datumet. Första tömningen från dagen märks i rubriken
   * och i påminnelsen, eftersom en egen händelse samma dag skulle få samma UID.
   */
  checkAreaFrom?: string
}): string {
  const { address, kommunName, schedule, notice, messages, chooseAgain, checkAreaFrom, host = 'sopor.hardyson.se', reminder = DEFAULT_REMINDER } = input

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Sopor//${host}//SV`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`Sopor – ${streetAndLocality(address)}`)}`,
    `X-WR-CALDESC:${escapeText([`Hämtschema för ${streetAndLocality(address)} (${kommunName}).`, notice, DISCLAIMER].filter(Boolean).join(' '))}`,
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
  ]

  const checkDate = checkAreaFrom && schedule.events.find((e) => e.date >= checkAreaFrom)?.date
  for (const event of schedule.events) {
    const names = sortFractions(event.fractions).map((f) => event.labels?.[f] ?? FRACTIONS[f].name)
    const check = event.date === checkDate ? CHECK_AREA : ''
    const summary = `Sopor: ${names.join(' + ')}${event.estimated ? ' (beräknat)' : ''}${check}`
    const eventMessages = messagesOn(messages, event.date)
    // Ett nytt meddelande ändrar händelsen, så tidsstämpeln följer med. Den beror bara på datan, så filen blir densamma vid varje bygge.
    const eventStamp = `${compact([schedule.updatedAt, ...eventMessages.map((m) => m.validFrom)].sort().at(-1)!)}T000000Z`
    const description = [event.warning, deviationText(event), event.estimated ? ESTIMATE_NOTE : undefined, notice, ...eventMessages.map((m) => `${m.title}: ${m.text}`), DISCLAIMER]
      .filter(Boolean)
      .join('\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uidPart(address.id)}-${event.date}@${host}`,
      `DTSTAMP:${eventStamp}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(event.date, 1))}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'TRANSP:TRANSPARENT',
      ...REMINDERS[reminder].alarms.flatMap(({ trigger, prefix }) => [
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(`${prefix}: ${names.join(' + ')}${check}`)}`,
        `TRIGGER:${trigger}`,
        'END:VALARM',
      ]),
      'END:VEVENT',
    )
  }

  if (chooseAgain) {
    // Ingen påminnelse: händelsen är ett besked, inte en tömning. UID:t kan inte krocka, eftersom schemat slutar dagen före.
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uidPart(address.id)}-${chooseAgain.date}@${host}`,
      `DTSTAMP:${compact(schedule.updatedAt)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(chooseAgain.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(chooseAgain.date, 1))}`,
      'SUMMARY:Sopor: välj område igen',
      `DESCRIPTION:${escapeText(`${chooseAgain.text}\n${chooseAgain.url}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/**
 * Kalender med en enda händelse som ber prenumeranten söka upp adressen igen. Används när en
 * live-källa inte längre hittar adressen, så att kalendern inte bara tyst slutar uppdateras.
 */
export function buildNoticeIcs(input: { addressId: string; today: string; host?: string }): string {
  const { addressId, today, host = 'sopor.hardyson.se' } = input
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Sopor//${host}//SV`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Sopor',
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
    'BEGIN:VEVENT',
    `UID:${uidPart(addressId)}-saknas@${host}`,
    `DTSTAMP:${compact(today)}T000000Z`,
    `DTSTART;VALUE=DATE:${compact(today)}`,
    `DTEND;VALUE=DATE:${compact(addDays(today, 1))}`,
    `SUMMARY:${escapeText(`Sopor: adressen hittades inte – sök upp den igen på ${host}`)}`,
    `DESCRIPTION:${escapeText(`Avfallsbolaget hittar inte längre adressen som den här kalendern gäller. Sök upp den igen på https://${host} och lägg till kalendern på nytt.`)}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

