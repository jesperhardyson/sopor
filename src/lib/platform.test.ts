import { describe, expect, it } from 'vitest'
import { isAndroid, mobilePlatform } from './platform'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

describe('mobilePlatform', () => {
  it('känner igen Android', () => expect(mobilePlatform(ANDROID)).toBe('android'))
  it('känner igen iPhone och iPad', () => {
    expect(mobilePlatform(IPHONE)).toBe('ios')
    expect(mobilePlatform(IPAD)).toBe('ios')
  })
  it('ger null på en dator, även en Mac', () => {
    expect(mobilePlatform(MAC)).toBeNull()
    expect(mobilePlatform(WINDOWS)).toBeNull()
    expect(mobilePlatform('')).toBeNull()
  })
  it('isAndroid följer samma regel', () => {
    expect(isAndroid(ANDROID)).toBe(true)
    expect(isAndroid(IPHONE)).toBe(false)
  })
})
