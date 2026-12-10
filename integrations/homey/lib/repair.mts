import type { SoporSchedule } from './api.mjs'
import { successors } from './messages.mjs'
import { deviceName } from './pairing.mjs'

/** Det Reparera behöver av enheten, så att logiken går att testa utan Homey. */
export interface RepairDevice {
  storedSchedule: SoporSchedule | null
  getName(): string
  setStoreValue(key: string, value: unknown): Promise<unknown>
  refresh(): Promise<unknown>
}

/**
 * Handlarna för vyn Reparera när enhetens område läggs ner. Användaren väljer själv, eftersom Sopor inte vet
 * var hen bor. Enhetens id och namn ändras inte (appar får inte byta dem), bara adressen den hämtar.
 */
export function repairHandlers(device: RepairDevice) {
  const choices = () => (device.storedSchedule ? successors(device.storedSchedule) : [])
  return {
    async successors() {
      return choices().map((s) => ({ id: s.id, name: s.name, description: [s.label, s.day].filter(Boolean).join(' · ') }))
    },
    /** `rename` är sant när enheten har kvar namnet från parningen, som nu nämner det gamla området. */
    async choose(id: string): Promise<{ rename: boolean }> {
      const schedule = device.storedSchedule
      const successor = choices().find((s) => s.id === id)
      if (!schedule || !successor) throw new Error(`Okänt område: ${id}`)
      await device.setStoreValue('url', successor.url)
      await device.refresh()
      return { rename: device.getName() === deviceName(schedule.address) }
    },
  }
}
