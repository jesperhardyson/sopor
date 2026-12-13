import { ArrowUpRight, Bell, Braces } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { SITE } from '@/config'
import type { Address } from '@/domain/types'
import { apiUrl, defaultOrigin } from '@/lib/calendar-links'
import { homeySearchText } from '@/lib/homey'
import { mobilePlatform } from '@/lib/platform'
import { getSource } from '@/sources'
import { StatusBadge } from './StatusBadge'

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Utan urklipp får man markera texten själv.
    }
  }

  return (
    <button type="button" onClick={copy} aria-label={label} className="shrink-0 text-sm font-extrabold text-primary">
      {copied ? 'Kopierad' : 'Kopiera'}
    </button>
  )
}

function Row({ name, status, soon, href, action, actionLabel, children }: {
  name: string
  status?: string
  soon?: boolean
  href: string
  action: string
  actionLabel: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 rounded-[14px] bg-surface-2 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="flex items-center gap-1.5">
          <span className="text-[15px] font-extrabold whitespace-nowrap text-text">{name}</span>
          {status && <StatusBadge soon={soon} onSurface2>{status}</StatusBadge>}
        </span>
        <a href={href} rel="noopener" aria-label={actionLabel} className="inline-flex items-center gap-1 text-sm font-extrabold text-primary">
          {action}
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </div>
      {children}
    </div>
  )
}

/** Raderna för appen. En telefon ser bara sin egen app, och en dator ser båda. */
function AppRows({ userAgent }: { userAgent?: string }) {
  const platform = mobilePlatform(userAgent)
  const ios = (
    <Row name={platform ? 'Appen' : 'iPhone'} href={SITE.appStoreUrl} action="Hämta" actionLabel="Hämta Sophämtning i App Store">
      <p className="text-[13px] text-text-2">Sophämtning för iPhone påminner dig och visar nästa tömning i en widget.</p>
    </Row>
  )
  const android = (
    <Row
      name={platform ? 'Appen' : 'Android'}
      status="Testversion"
      href="/android"
      action="Bli testare"
      actionLabel="Bli testare i appen Sophämtning för Android"
    >
      <p className="text-[13px] text-text-2">Sophämtning för Android är i testning. Var med i två veckor, så når appen Google Play.</p>
    </Row>
  )
  if (platform === 'ios') return ios
  if (platform === 'android') return android
  return (
    <>
      {ios}
      {android}
    </>
  )
}

/** Adressidans ruta om påminnelser: appen, Homey och Home Assistant, med API-länken för utvecklare längst ner. */
export function SmartHomeBox({ address, origin = defaultOrigin(), userAgent }: { address: Address; origin?: string; userAgent?: string }) {
  const byArea = getSource(address.sourceId)?.selection === 'area'
  const search = homeySearchText(address, byArea)
  const api = apiUrl(address, origin)

  return (
    <aside className="flex flex-col gap-3 rounded-[20px] border border-border bg-surface p-4">
      <div className="flex items-center gap-3.5">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-surface-2 text-text">
          <Bell className="size-5" aria-hidden />
        </span>
        <div className="flex flex-col gap-[3px]">
          <h2 className="text-base font-extrabold text-text">Påminnelse</h2>
          <p className="text-sm leading-[1.4] text-text-2">Få veta kvällen innan, i appen, i Homey eller i Home Assistant.</p>
        </div>
      </div>
      <AppRows userAgent={userAgent} />
      <Row name="Homey" status="Testversion" href={SITE.homeyAppUrl} action="Installera" actionLabel="Installera Sophämtning i Homey">
        <p className="text-[13px] text-text-2">Sök på {byArea ? 'det här området' : 'den här adressen'} i appen Sophämtning:</p>
        <div className="flex items-center justify-between gap-2 rounded-[10px] bg-surface px-3 py-2">
          <span className="min-w-0 text-sm font-bold break-words text-text">{search}</span>
          <CopyButton text={search} label="Kopiera söktexten" />
        </div>
      </Row>
      <Row name="Home Assistant" href={SITE.homeAssistantUrl} action="Installera" actionLabel="Installera Sophämtning i Home Assistant">
        <p className="text-[13px] text-text-2">Sök på samma {byArea ? 'område' : 'adress'} när du lägger till Sophämtning.</p>
      </Row>
      <div className="flex items-center gap-2 px-0.5">
        <Braces className="size-4 shrink-0 text-text-2" aria-hidden />
        <a href={api} rel="noopener" className="min-w-0 flex-1 text-sm font-bold text-text-2">
          API-länk för utvecklare
        </a>
        <CopyButton text={api} label="Kopiera API-länken" />
      </div>
    </aside>
  )
}
