import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import type { Kalla } from '@/data/kallor'
import { AllKommunerLink, BackLink, KommunColumn } from './KommunContent'

const body = 'text-[15px] leading-[1.45] text-text-2'

/** Webbadressen utan protokoll och avslutande snedstreck, så som den skrivs i text. */
const displayUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** Källsidan, både i appen och i den statiska HTML-filen. Därför bara props, ingen webbläsare. */
export function KallorContent({ kallor }: { kallor: Kalla[] }) {
  return (
    <KommunColumn>
      <BackLink to="/">Startsidan</BackLink>
      <div className="flex flex-col gap-2.5">
        <h1 className="text-[34px] leading-[1.1] font-extrabold tracking-[-0.8px] text-text md:text-[44px]">Varifrån kommer schemana?</h1>
        <p className="text-[17px] leading-[1.45] text-text-2">
          Sopor är en inofficiell tjänst och företräder inte någon kommun, myndighet eller något avfallsbolag. Schemana hämtas från de uppgifter som
          kommunerna och avfallsbolagen själva publicerar på sina webbplatser. Vid avvikelser gäller alltid deras information.
        </p>
        <p className={body}>Det gäller både webbplatsen, API:t och appen Sophämtning. Här är alla källor, med länkar till deras egna webbplatser.</p>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold text-text">Källor ({kallor.length})</h2>
        <ul className="flex flex-col divide-y divide-border">
          {kallor.map((k) => (
            <li key={`${k.name} ${k.url}`} aria-label={k.name} className="flex flex-col gap-1 py-3">
              <a href={k.url} rel="noopener" className="inline-flex items-center gap-1.5 self-start text-[15px] font-bold text-primary">
                {k.name}
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
              <span className="text-[13px] break-all text-text-2">{displayUrl(k.url)}</span>
              <p className={body}>
                {k.kommuner.map((kommun, i) => (
                  <span key={kommun.slug}>
                    {i > 0 && ', '}
                    <Link to={`/kommuner/${kommun.slug}`} className="hover:text-text hover:underline">
                      {kommun.name}
                    </Link>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <AllKommunerLink />
    </KommunColumn>
  )
}
