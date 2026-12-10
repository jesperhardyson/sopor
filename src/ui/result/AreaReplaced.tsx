import { ChevronRight, Megaphone } from 'lucide-react'
import { Link } from 'react-router'
import { formatFull } from '@/domain/dates'
import type { SourceMessage } from '@/domain/messages'
import type { Area } from '@/domain/types'
import { moveChoices, replaceSaved } from '@/lib/storage'

/**
 * Området läggs ner: källans besked och de områden som ersätter det. Ett val byter det sparade området och
 * gatuvalen, som Byt område gör, och resultatsidan påminner sedan om kalendern.
 */
export function AreaReplaced({ area, areas, message, sourceId, today }: { area: Area; areas: Area[]; message?: SourceMessage; sourceId: string; today: string }) {
  const retired = area.retired!
  const successors = retired.replacedBy.flatMap((id) => areas.filter((a) => a.id === id))
  // Ett område som ersätter flera ärver inget schema, så det har inga hämtningar före bytet.
  const startsLater = successors.filter((s) => today < retired.on && areas.filter((a) => a.retired?.replacedBy.includes(s.id)).length > 1)

  function choose(successor: Area) {
    replaceSaved(sourceId, area.id, { id: successor.id, street: successor.name })
    moveChoices(sourceId, area.id, successor)
  }

  return (
    <div role="status" className="flex gap-3 rounded-[14px] bg-warn-bg px-4 py-3.5 text-warn">
      <Megaphone className="size-[22px] shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-[15px] font-extrabold">{message?.title ?? 'Välj nytt område'}</h2>
          {message && <p className="text-sm leading-[1.4]">{message.text}</p>}
        </div>
        <div className="flex flex-col overflow-hidden rounded-2xl bg-surface">
          {successors.map((s) => (
            <Link
              key={s.id}
              to={`/${sourceId}/${s.id}`}
              state={{ areaChanged: true }}
              onClick={() => choose(s)}
              className="tryck flex items-center gap-3 border-b border-border px-4 py-3.5 last:border-b-0"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-start justify-between gap-2">
                  <span className="text-base font-extrabold text-text">{s.name}</span>
                  {s.label && <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[13px] font-extrabold text-brand-text">{s.label}</span>}
                </span>
                <span className="text-[15px] font-bold text-brand-text">{s.day}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-text-2" aria-hidden />
            </Link>
          ))}
        </div>
        {startsLater.map((s) => (
          <p key={s.id} className="text-sm leading-[1.4]">
            {`${s.label ?? s.name} har hämtningar från ${formatFull(retired.on)}. Byt på eller efter den dagen, eller behåll kalendern för det gamla området till dess.`}
          </p>
        ))}
      </div>
    </div>
  )
}
