import Homey from 'homey'
import type SoporApp from '../../app.mjs'
import { SoporError, type SoporSchedule } from '../../lib/api.mjs'
import { addDays, languageOf, shortDate, stockholmTime, todayInStockholm } from '../../lib/dates.mjs'
import { activeMessages, newMessages, successors, warningText } from '../../lib/messages.mjs'
import { REMINDER_TIMES, isValidTime, reminderDue } from '../../lib/reminder.mjs'
import { KNOWN_FRACTIONS, changeText, collectedOn, daysToNext, fractionIds, fractionName, fractionsOn, nextText, scheduleChanges, summary, tomorrowText, withoutFractions } from '../../lib/schedule.mjs'

const TICK_MS = 15 * 60_000
const REMINDER_TICK_MS = 60_000
const REFRESH_MS = 6 * 3_600_000
const RETRY_MS = 3_600_000
const PREFIX = 'sopor_next.'
const BASE_CAPABILITIES = ['sopor_summary', 'sopor_days', 'sopor_tomorrow']

/** Triggerkorten som går vid en inställd tid, och dagarna framåt de gäller. */
const REMINDERS = [
  { card: 'hamtas_i_morgon', store: 'reminded', ...REMINDER_TIMES.tomorrow },
  { card: 'hamtas_i_dag', store: 'remindedToday', ...REMINDER_TIMES.today },
]

/** Capability-id får bara innehålla a–z, 0–9 och _. */
const capabilityFor = (fraction: string) => PREFIX + fraction.toLowerCase().replace(/[^a-z0-9_]/g, '_')

export default class AddressDevice extends Homey.Device {
  private nextFetch = 0
  private timers: NodeJS.Timeout[] = []
  /** Varningen som senast visades, så att den inte skrivs om var 15:e minut. */
  private warning: string | null | undefined
  /** Omritningar kan gå samtidigt (timern och inställningarna). Kön gör att ett meddelande bara triggar en gång. */
  private messageQueue: Promise<void> = Promise.resolve()

  async onInit() {
    await this.migrate()
    this.timers = [
      this.homey.setInterval(() => this.tick(), TICK_MS),
      this.homey.setInterval(() => this.remind().catch(this.error), REMINDER_TICK_MS),
    ]
    await this.tick()
  }

  /** Homey stannar timrarna när appen stängs, men inte när en enhet tas bort. */
  async onDeleted() {
    for (const timer of this.timers) this.homey.clearInterval(timer)
    this.timers = []
  }

  /** Äldre enheter saknar nyare rader. Fraktionsraderna läggs om så att de hamnar sist. */
  private async migrate() {
    const missing = BASE_CAPABILITIES.filter((capability) => !this.hasCapability(capability))
    if (!missing.length) return
    for (const capability of missing) await this.addCapability(capability)
    for (const capability of this.getCapabilities()) {
      if (capability.startsWith(PREFIX)) await this.removeCapability(capability)
    }
  }

  async onSettings({ newSettings }: { newSettings: Record<string, unknown> }) {
    for (const { setting } of REMINDERS) {
      const time = newSettings[setting]
      if (typeof time === 'string' && !isValidTime(time)) throw new Error(this.homey.__('device.badTime'))
    }
    // Inställningarna sparas när onSettings är klar. Rita om efter det, så att dolda fraktioner försvinner.
    this.homey.setTimeout(() => this.render().catch(this.error), 1000)
  }

  /** Triggerkorten "hämtas i morgon" och "hämtas i dag": en gång om dagen vid sin tid, om något hämtas. */
  private async remind() {
    const schedule = this.schedule
    if (!schedule) return
    const today = todayInStockholm()
    const now = stockholmTime()
    for (const reminder of REMINDERS) {
      const time = this.getSetting(reminder.setting) ?? reminder.fallback
      if (!reminderDue({ now, time, today, lastFired: this.getStoreValue(reminder.store) ?? null })) continue
      await this.setStoreValue(reminder.store, today)
      const fractions = fractionsOn(schedule, today, reminder.daysAhead)
      if (!fractions.length) continue
      const tokens = {
        fraktioner: fractions.map((id) => fractionName(schedule, id)).join(', '),
        antal: fractions.length,
        datum: shortDate(addDays(today, reminder.daysAhead), this.lang),
      }
      await this.homey.flow.getDeviceTriggerCard(reminder.card).trigger(this, tokens, { fractions })
    }
  }

  /** Triggern "Hämtschemat ändrades", en gång per fraktion vars nästa hämtning ändrats. */
  private async announceChanges(before: SoporSchedule, after: SoporSchedule) {
    const card = this.homey.flow.getDeviceTriggerCard('schema_andrat')
    for (const change of scheduleChanges(before, after, todayInStockholm())) {
      const tokens = {
        fraktion: fractionName(after, change.fraction),
        text: changeText(after, change, this.lang),
        tidigare: change.from ? shortDate(change.from, this.lang) : '',
        nytt: change.to ? shortDate(change.to, this.lang) : '',
        orsak: change.reason ?? '',
      }
      await card.trigger(this, tokens, { fractions: [change.fraction] })
    }
  }

  /** Homeys språk. Läses varje gång, så att texterna följer med om användaren byter. */
  private get lang() {
    return languageOf(this.homey.i18n.getLanguage())
  }

  /** Det sparade schemat utan de fraktioner som användaren dolt. */
  get schedule(): SoporSchedule | null {
    const schedule = this.storedSchedule
    return schedule && withoutFractions(schedule, this.hiddenFractions(this.getSettings()))
  }

  /** Hela det sparade schemat. Kärlen väljer sina avfallstyper själva. */
  get storedSchedule(): SoporSchedule | null {
    return this.getStoreValue('schedule') ?? null
  }

  private hiddenFractions(settings: Record<string, unknown>): string[] {
    return KNOWN_FRACTIONS.filter((id) => settings[`visa_${id}`] === false)
  }

  /** Hämtar när det är dags, och räknar alltid om texterna, så att "i dag" byts vid midnatt. */
  private async tick() {
    if (Date.now() >= this.nextFetch) await this.refresh().catch((error) => this.onFetchError(error))
    await this.render().catch(this.error)
  }

  /** Hämtar schemat direkt. Kastar vid fel, så att flödeskortet "Uppdatera schemat" visar det. */
  async refresh() {
    const { client } = this.homey.app as SoporApp
    const before = this.schedule
    await this.setStoreValue('schedule', await client.schedule(this.getStoreValue('url')))
    if (before) await this.announceChanges(before, this.schedule!).catch(this.error)
    this.nextFetch = Date.now() + REFRESH_MS
    await this.setAvailable()
    await this.render()
    // Kärlen vid adressen ritar om direkt
    const { schedules } = this.homey.app as SoporApp
    schedules.emit('schedule', (this.getData() as { id: string }).id)
  }

  /** Behåller senaste svaret vid tillfälliga fel. Bara 404 och "inget svar än" gör enheten otillgänglig. */
  private async onFetchError(error: unknown) {
    this.nextFetch = Date.now() + RETRY_MS
    this.error('Hämtningen misslyckades:', error)
    if (error instanceof SoporError && error.status === 404) await this.setUnavailable(this.homey.__('device.gone'))
    else if (!this.schedule) await this.setUnavailable(this.homey.__('device.waiting'))
  }

  private async render() {
    const schedule = this.schedule
    if (!schedule) return
    const today = todayInStockholm()
    const wanted = new Map(fractionIds(schedule).map((id) => [capabilityFor(id), id]))

    for (const capability of this.getCapabilities()) {
      if (capability.startsWith(PREFIX) && !wanted.has(capability)) await this.removeCapability(capability)
    }
    for (const [capability, fraction] of wanted) {
      if (!this.hasCapability(capability)) {
        await this.addCapability(capability)
        const name = fractionName(schedule, fraction)
        await this.setCapabilityOptions(capability, { title: { en: name, sv: name } })
      }
      await this.setCapabilityValue(capability, nextText(schedule, today, fraction, this.lang))
    }
    await this.setCapabilityValue('sopor_summary', summary(schedule, today, this.lang))
    await this.setCapabilityValue('sopor_tomorrow', tomorrowText(schedule, today, this.lang))
    await this.setCapabilityValue('sopor_days', daysToNext(schedule, today))
    await this.showMessages(today)
  }

  /** Källans meddelanden: en varning på enheten medan de gäller, och triggern en gång per meddelande. */
  private showMessages(today: string) {
    this.messageQueue = this.messageQueue.then(() => this.showMessagesNow(today)).catch(this.error)
    return this.messageQueue
  }

  private async showMessagesNow(today: string) {
    // Hela schemat, eftersom dolda avfallstyper inte påverkar meddelandena
    const schedule = this.storedSchedule
    if (!schedule) return
    // Läggs området ner pekar varningen på Reparera, där användaren väljer ett nytt
    const retired = successors(schedule).length ? this.homey.__('device.areaRetired') : null
    const warning = warningText(activeMessages(schedule, today), retired)
    if (warning !== this.warning) {
      if (warning) await this.setWarning(warning)
      else await this.unsetWarning()
      this.warning = warning
    }
    const { fresh, seen } = newMessages(schedule, today, this.getStoreValue('seenMessages') ?? [])
    if (!fresh.length) return
    await this.setStoreValue('seenMessages', seen)
    const card = this.homey.flow.getDeviceTriggerCard('nytt_meddelande')
    for (const m of fresh) await card.trigger(this, { rubrik: m.title, text: m.text, lank: m.url ?? '' })
  }

  private requireSchedule(): SoporSchedule {
    const schedule = this.schedule
    if (!schedule) throw new Error(this.homey.__('device.waiting'))
    return schedule
  }

  isCollected(fraction: string | null, daysAhead: number): boolean {
    return collectedOn(this.requireSchedule(), todayInStockholm(), daysAhead, fraction)
  }

  whatIsCollected(daysAhead: number): { fraktioner: string; antal: number } {
    const schedule = this.requireSchedule()
    const fractions = fractionsOn(schedule, todayInStockholm(), daysAhead)
    return { fraktioner: fractions.map((id) => fractionName(schedule, id)).join(', '), antal: fractions.length }
  }
}
