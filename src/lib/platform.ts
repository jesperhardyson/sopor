const currentUserAgent = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent)

export function isAndroid(userAgent: string = currentUserAgent()): boolean {
  return /android/i.test(userAgent)
}

/**
 * Telefonens plattform, för att visa rätt app först. En iPad som visar datorversionen
 * säger att den är en Mac och räknas som dator, och då visas båda apparna.
 */
export function mobilePlatform(userAgent: string = currentUserAgent()): 'ios' | 'android' | null {
  if (isAndroid(userAgent)) return 'android'
  if (/iphone|ipad|ipod/i.test(userAgent)) return 'ios'
  return null
}
