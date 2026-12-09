import { useEffect, useState } from 'react'
import { buildKallor, type Kalla } from '@/data/kallor'
import { kommunPages } from '@/providers/registry'
import { usePageTitle } from '../hooks/usePageTitle'
import { BackLink, KommunColumn } from '../kommun/KommunContent'
import { KallorContent } from '../kommun/KallorContent'
import { embeddedData } from '../kommun/embedded'
import { ErrorState } from '../result/ResultStates'

export function KallorRoute() {
  usePageTitle('Källor – Sopor')
  const [kallor, setKallor] = useState(() => embeddedData<Kalla[]>('/kallor'))
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (kallor) return
    let current = true
    void kommunPages().then((pages) => {
      if (!current) return
      if (pages) setKallor(buildKallor(pages))
      else setFailed(true)
    })
    return () => {
      current = false
    }
  }, [kallor, attempt])

  if (kallor) return <KallorContent kallor={kallor} />
  return (
    <KommunColumn>
      <BackLink to="/">Startsidan</BackLink>
      {failed ? <ErrorState onRetry={() => { setFailed(false); setAttempt((a) => a + 1) }} /> : <div aria-busy className="h-40 rounded-[20px] bg-surface" />}
    </KommunColumn>
  )
}
