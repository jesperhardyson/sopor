// Ritar widgetens förhandsvisningar (preview-light.png och preview-dark.png).
// Homeys riktlinjer: enkla former, ingen text, inga skärmdumpar och transparent bakgrund.
// Kör: npx tsx scripts/forhandsvisning.mts
import sharp from 'sharp'

type Tema = { kort: string; skugga: string; linje: string; linje2: string; snart: string; accent: string; ruta: string }

const LJUST: Tema = { kort: '#ffffff', skugga: '#000000', linje: '#c9cfcb', linje2: '#e1e5e2', snart: '#cfebd8', accent: '#157a46', ruta: '#e9eae7' }
const MORKT: Tema = { kort: '#1f2a23', skugga: '#000000', linje: '#4a574f', linje2: '#36423b', snart: '#1a3d28', accent: '#4cc384', ruta: '#2f3a33' }

function rad(y: number, snart: boolean, bredd: number, t: Tema): string {
  const bakgrund = snart ? `<rect x="156" y="${y}" width="712" height="112" rx="28" fill="${t.snart}"/>` : ''
  const ruta = snart ? t.accent : t.ruta
  const fyllning = snart ? t.kort : t.linje
  return `${bakgrund}
    <rect x="172" y="${y + 16}" width="80" height="80" rx="26" fill="${ruta}"/>
    <circle cx="212" cy="${y + 56}" r="16" fill="${fyllning}" opacity="${snart ? 0.9 : 1}"/>
    <rect x="280" y="${y + 30}" width="${bredd}" height="22" rx="11" fill="${t.linje}"/>
    <rect x="280" y="${y + 66}" width="${bredd * 0.55}" height="16" rx="8" fill="${t.linje2}"/>
    <rect x="${852 - 120}" y="${y + 45}" width="120" height="22" rx="11" fill="${snart ? t.accent : t.linje}"/>`
}

function svg(t: Tema): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <filter id="skugga" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="12" stdDeviation="24" flood-color="${t.skugga}" flood-opacity="0.12"/>
    </filter>
  </defs>
  <rect x="132" y="217" width="760" height="590" rx="40" fill="${t.kort}" filter="url(#skugga)"/>
  <rect x="172" y="257" width="260" height="24" rx="12" fill="${t.linje}"/>
  <circle cx="836" cy="269" r="16" fill="none" stroke="${t.accent}" stroke-width="6"/>
  ${rad(311, true, 200, t)}
  ${rad(431, true, 260, t)}
  ${rad(551, false, 220, t)}
  ${rad(671, false, 300, t)}
</svg>`
}

const mapp = new URL('../widgets/nasta-hamtning/', import.meta.url)
for (const [namn, tema] of [['light', LJUST], ['dark', MORKT]] as const) {
  await sharp(Buffer.from(svg(tema))).png().toFile(new URL(`preview-${namn}.png`, mapp).pathname)
}
