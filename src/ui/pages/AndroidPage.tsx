import { ArrowLeft, Download, Mail, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { SITE } from '@/config'
import { usePageTitle } from '../hooks/usePageTitle'

const STEPS: { title: string; text: string; label: string; href: string; icon: LucideIcon }[] = [
  {
    title: 'Gå med i testgruppen',
    text: 'Öppna gruppen och tryck Gå med i gruppen. Du behöver ett Google-konto, samma som i Play Butik på telefonen.',
    label: 'Gå med i gruppen',
    href: SITE.androidGroupUrl,
    icon: Users,
  },
  {
    title: 'Bli testare',
    text: 'Tryck Bli testare på Google Plays sida. Det går först när du är med i gruppen.',
    label: 'Bli testare',
    href: SITE.androidTestUrl,
    icon: UserPlus,
  },
  {
    title: 'Installera appen',
    text: 'Sök på Sophämtning i Play Butik på telefonen och installera den som vanligt. Det kan ta en stund innan den syns.',
    label: 'Öppna Play Butik',
    href: SITE.playStoreUrl,
    icon: Download,
  },
]

const h2 = 'text-xl font-extrabold tracking-[-0.3px] text-text'
const body = 'text-[15px] leading-normal text-text-2'
const button = 'inline-flex items-center gap-2 rounded-[14px] px-4 py-3 text-[15px] font-bold'

/** Sidan för den som vill testa appen Sophämtning för Android. Puffarna på startsidan och adressidan leder hit. */
export function AndroidPage() {
  usePageTitle('Sophämtning för Android – Sopor')
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-9 px-5 pt-1 pb-10 md:px-0 md:pt-6 md:pb-20">
      <div className="flex flex-col gap-3">
        <Link to="/" className="inline-flex items-center gap-1.5 self-start py-1.5 text-[15px] font-extrabold text-primary">
          <ArrowLeft className="size-[18px]" aria-hidden />
          Tillbaka
        </Link>
        <h1 className="text-[34px] leading-[1.15] font-extrabold tracking-[-0.8px] text-text">Sophämtning för Android</h1>
        <p className="text-[17px] leading-[1.45] text-text-2">
          Appen påminner dig kvällen innan och visar nästa tömning i en widget. Den är i testning, och för att den ska få finnas i
          Google Play behöver vi minst 12 testare som är med i två veckor.
        </p>
      </div>

      <ol aria-label="Så blir du testare" className="flex flex-col gap-9">
        {STEPS.map(({ title, text, label, href, icon: Icon }, i) => (
          <li key={title} className="flex flex-col items-start gap-3">
            <div className="flex gap-1.5">
              <span className={h2} aria-hidden>
                {i + 1}.
              </span>
              <h2 className={h2}>{title}</h2>
            </div>
            <p className={body}>{text}</p>
            <a href={href} rel="noopener" className={`${button} bg-primary text-on-primary`}>
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </a>
          </li>
        ))}
      </ol>

      <section className="flex flex-col gap-3">
        <h2 className={h2}>Varför två veckor?</h2>
        <p className={body}>
          Google släpper bara ut en ny app för alla när minst 12 personer har testat den i 14 dagar i följd. Går du ur testet börjar
          dina dagar om, så ha gärna kvar appen en tid.
        </p>
      </section>

      <section className="flex flex-col items-start gap-3">
        <h2 className={h2}>Hittat något?</h2>
        <p className={body}>Skriv till oss om något inte fungerar eller om du har en idé. Det är det testet är till för.</p>
        <a href={`mailto:${SITE.contactEmail}`} className={`${button} border border-border bg-surface text-text`}>
          <Mail className="size-[18px]" aria-hidden />
          Skriv till oss
        </a>
      </section>
    </div>
  )
}
