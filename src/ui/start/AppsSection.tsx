import { Download, Smartphone, UserPlus } from 'lucide-react'
import { SITE } from '@/config'
import { mobilePlatform } from '@/lib/platform'
import { IntegrationCard, type Integration } from '../integrations/IntegrationCards'

const IPHONE: Integration = {
  name: 'iPhone',
  icon: Smartphone,
  sub: 'Appen Sophämtning · App Store',
  text: 'Lägg till din adress, så påminner appen dig när det är dags att ställa ut kärlen.',
  points: ['Påminnelse kvällen innan, eller på morgonen', 'Widget, låsskärm och Live Activity', 'Dela adresserna med ditt hushåll'],
  link: { label: 'Hämta i App Store', href: SITE.appStoreUrl, icon: Download, primary: true },
}

const ANDROID: Integration = {
  name: 'Android',
  icon: Smartphone,
  status: 'Testversion',
  sub: 'Appen Sophämtning · Google Play',
  text: 'Appen är nästan klar för Google Play. Bli testare nu och hjälp den dit.',
  points: [
    'Påminnelse kvällen innan, eller på morgonen',
    'Widget och pågående notis på tömningsdagen',
    'Var med i två veckor, så når appen Google Play',
  ],
  link: { label: 'Bli testare', href: '/android', icon: UserPlus, primary: true },
}

/** Startsidans avsnitt om appen. På en Android-telefon kommer Android-kortet först. */
export function AppsSection({ userAgent }: { userAgent?: string }) {
  const apps = mobilePlatform(userAgent) === 'android' ? [ANDROID, IPHONE] : [IPHONE, ANDROID]
  return (
    <section
      aria-labelledby="appen-start-rubrik"
      className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-5 pt-12 lg:gap-10 lg:px-0 lg:pt-6 lg:pb-12"
    >
      <div className="flex flex-col gap-2 lg:gap-2.5">
        <p className="text-[13px] font-extrabold tracking-[1.4px] text-primary uppercase">Appen</p>
        <h2
          id="appen-start-rubrik"
          className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.8px] text-text lg:max-w-[620px] lg:text-4xl lg:tracking-[-1px]"
        >
          Sophämtning i mobilen
        </h2>
        <p className="text-[15px] leading-[1.4] text-text-2 lg:max-w-[620px] lg:text-base">
          Appen påminner dig kvällen innan, visar nästa tömning i en widget och låter dig bocka av när kärlen står ute. Gratis och utan konto.
        </p>
      </div>
      <div className="grid w-full gap-3.5 md:grid-cols-2 md:gap-4">
        {apps.map((app) => (
          <IntegrationCard key={app.name} {...app} />
        ))}
      </div>
    </section>
  )
}
