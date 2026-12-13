import { ChevronRight, Megaphone, Smartphone, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { daysBetween, formatLong, formatShort, relativeDayLabel } from '@/domain/dates'
import { activeMessages } from '@/domain/messages'
import { nextPickup, SCHEDULE_ENDING_DAYS } from '@/domain/schedule'
import { streetAndLocality } from '@/domain/address'
import { getSource } from '@/sources'
import { clearSaved, loadSaved, removeSaved, renameSaved, type SavedAddress } from '@/lib/storage'
import { FractionIcon } from '../components/FractionIcon'
import { useAreas } from '../hooks/useAreas'
import { useSchedule } from '../hooks/useSchedule'
import { ForgetAll } from './ForgetAll'
import { NameIcon } from './NameIcon'
import { useToday } from '../hooks/useToday'

/** `withMessages` bara på första kortet per källa, så att samma besked inte upprepas. */
function SavedCard({ saved, today, withMessages }: { saved: SavedAddress; today: string; withMessages: boolean }) {
  const [state] = useSchedule(saved.sourceId, saved.addressId)
  // Även det sparade schemat, så att kortet inte blinkar till medan källan frågas
  const next = 'schedule' in state ? nextPickup(state.schedule, today) : null
  const until = 'schedule' in state ? state.schedule.validTo : undefined
  const left = until ? daysBetween(today, until) : -1
  const source = getSource(saved.sourceId)
  // Ett område har egna meddelanden när det ändras, t.ex. Välj nytt område. De visas på varje kort.
  const [areas] = useAreas(source?.selection === 'area' ? source : undefined)
  const area = areas.status === 'ready' ? areas.index.areas.find((a) => a.id === saved.addressId) : undefined
  const messages = [...(withMessages ? activeMessages(source?.messages, today) : []), ...activeMessages(area?.messages, today)]
  return (
    <Link
      to={`/${saved.sourceId}/${saved.addressId}`}
      className="tryck flex items-center gap-3.5 rounded-[18px] border border-border bg-surface p-4 hover:border-primary"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-1.5">
          <NameIcon name={saved.name} className="size-4 shrink-0 text-primary" />
          <span className="truncate text-base font-extrabold text-text">{saved.name}</span>
        </span>
        <span className="truncate text-sm text-text-2">
          {streetAndLocality(saved)}
        </span>
        {next && (
          <span className="flex flex-wrap items-center gap-x-1.5 pt-1 text-sm">
            <span className="font-extrabold text-brand-text">{formatShort(next.date)}</span>
            <span className="text-text-2">· {relativeDayLabel(daysBetween(today, next.date))}</span>
          </span>
        )}
        {messages.map((m) => (
          <span key={m.id} className="flex items-center gap-1 text-[13px] font-semibold text-warn">
            <Megaphone className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{m.title}</span>
          </span>
        ))}
        {until && left >= 0 && left <= SCHEDULE_ENDING_DAYS && (
          <span className="text-[13px] font-semibold text-warn">
            Schemat slutar {formatLong(until).day} {formatLong(until).month.slice(0, 3)}
          </span>
        )}
      </span>
      {next && (
        <span className="flex shrink-0 items-center -space-x-2" aria-hidden>
          {next.fractions.map((f) => (
            <FractionIcon key={f} fraction={f} className="size-[34px] rounded-full border-2 border-surface [&_svg]:size-4" />
          ))}
        </span>
      )}
      <ChevronRight className="size-5 shrink-0 text-text-2" aria-hidden />
    </Link>
  )
}

export function SavedList({ today: fixedToday }: { today?: string }) {
  const liveToday = useToday()
  const today = fixedToday ?? liveToday
  const [saved, setSaved] = useState(loadSaved)
  const [editing, setEditing] = useState(false)

  if (saved.length === 0) return null

  return (
    <section id="mina-adresser" className="flex flex-col gap-2.5 pt-4" aria-labelledby="mina-adresser-rubrik">
      <div className="flex items-center justify-between px-1">
        <h2 id="mina-adresser-rubrik" className="text-[15px] font-extrabold text-text">
          Mina adresser
        </h2>
        <button type="button" onClick={() => setEditing((e) => !e)} className="relative text-sm font-bold text-primary after:absolute after:-inset-x-2 after:-inset-y-3">
          {editing ? 'Klar' : 'Hantera'}
        </button>
      </div>

      {saved.map((s, i) => {
        const key = `${s.sourceId}/${s.addressId}`
        if (editing) {
          return (
            <div key={key} className="flex items-center gap-3 rounded-[18px] border border-border bg-surface p-4">
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="sr-only">Namn för {s.street}</span>
                <input
                  defaultValue={s.name}
                  onBlur={(e) => e.target.value.trim() && setSaved(renameSaved(s.sourceId, s.addressId, e.target.value.trim()))}
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-base font-extrabold text-text"
                />
                <span className="text-sm text-text-2">
                  {streetAndLocality(s)}
                </span>
              </label>
              <button
                type="button"
                aria-label={`Glöm ${s.name}`}
                onClick={() => setSaved(removeSaved(s.sourceId, s.addressId))}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold text-warn hover:bg-warn-bg"
              >
                <Trash2 className="size-4" aria-hidden />
                Glöm
              </button>
            </div>
          )
        }
        const firstOfSource = saved.findIndex((x) => x.sourceId === s.sourceId) === i
        return <SavedCard key={key} saved={s} today={today} withMessages={firstOfSource} />
      })}

      {editing && <ForgetAll label="Glöm alla adresser på den här enheten" onConfirm={() => setSaved(clearSaved())} />}

      <p className="flex items-center gap-1.5 px-1 py-0.5 text-[13px] text-text-2">
        <Smartphone className="size-3.5" aria-hidden />
        Sparas bara på den här enheten.
      </p>
    </section>
  )
}
