import { describe, it, expect, afterEach } from 'vitest'
import { parsePlatform, alarmBlockerFor, detectPlatform, resetPlatformCache } from '../platform'
import type { PlatformSignals, PlatformInfo } from '../platform'

// Real-world UA strings (from the detection articles / MDN / browser strings).
const IPHONE_17_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
// iPadOS 13+ with "Request Desktop Website" (default): identical to macOS Safari.
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Safari/605.1.15'
const IPAD_MOBILE_UA =
  'Mozilla/5.0 (iPad; CPU OS 15_9 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.9 Mobile/15E148 Safari/604.1'
const MACOS_SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
const CHROME_ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
const FIREFOX_ANDROID_UA = 'Mozilla/5.0 (Android 13; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0'
const CHROME_WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const INSTAGRAM_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 332.0.0.16.110 (iPhone16,2; iOS 17_5_1)'
const FACEBOOK_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/451.0.0.34.108;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/en_US;FBOP/5]'
const CHIOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1'

function signals(over: Partial<PlatformSignals> = {}): PlatformSignals {
  return {
    userAgent: CHROME_WINDOWS_UA,
    platform: 'Win32',
    maxTouchPoints: 0,
    standaloneMediaQuery: false,
    navigatorStandalone: false,
    standaloneReferrer: false,
    chromiumBrands: null,
    ...over,
  }
}

function platformInfo(over: Partial<PlatformInfo> = {}): PlatformInfo {
  return {
    isIOS: false,
    isStandalone: false,
    iosVersion: null,
    iosVersionAtLeast16_4: null,
    isInAppBrowser: false,
    isChromium: false,
    isFirefoxAndroid: false,
    ...over,
  }
}

describe('parsePlatform — iOS detection', () => {
  it('detects iPhone Safari from the UA token and parses the OS version', () => {
    const p = parsePlatform(signals({ userAgent: IPHONE_17_UA }))
    expect(p.isIOS).toBe(true)
    expect(p.iosVersion).toBe('17.5')
    expect(p.iosVersionAtLeast16_4).toBe(true)
    expect(p.isChromium).toBe(false)
  })

  it('detects iPadOS 13+ masquerading as macOS via MacIntel + touch points', () => {
    const p = parsePlatform(signals({ userAgent: IPAD_DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 5 }))
    expect(p.isIOS).toBe(true)
    // The Version/ token on a masquerading iPad is the iPadOS version.
    expect(p.iosVersion).toBe('16.4')
    expect(p.iosVersionAtLeast16_4).toBe(true)
  })

  it('does NOT flag a real Mac (same UA, zero touch points)', () => {
    const p = parsePlatform(signals({ userAgent: MACOS_SAFARI_UA, platform: 'MacIntel', maxTouchPoints: 0 }))
    expect(p.isIOS).toBe(false)
    expect(p.iosVersion).toBeNull()
  })

  it('detects iPad in mobile mode and versions below 16.4', () => {
    const p = parsePlatform(signals({ userAgent: IPAD_MOBILE_UA }))
    expect(p.isIOS).toBe(true)
    expect(p.iosVersion).toBe('15.9')
    expect(p.iosVersionAtLeast16_4).toBe(false)
  })

  it('falls back to navigator.platform when the UA carries no version', () => {
    const p = parsePlatform(signals({ userAgent: '', platform: 'iPhone' }))
    expect(p.isIOS).toBe(true)
    expect(p.iosVersion).toBeNull()
    expect(p.iosVersionAtLeast16_4).toBeNull()
  })

  it('handles iOS 26+ (numeric, not lexicographic, comparison)', () => {
    const p = parsePlatform(signals({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' }))
    expect(p.iosVersion).toBe('26.0')
    expect(p.iosVersionAtLeast16_4).toBe(true)
  })

  it('treats iOS Chrome (CriOS) as iOS, not Chromium', () => {
    const p = parsePlatform(signals({ userAgent: CHIOS_UA }))
    expect(p.isIOS).toBe(true)
    expect(p.isChromium).toBe(false)
  })
})

describe('parsePlatform — standalone (installed app)', () => {
  it('detects standalone via the display-mode media query', () => {
    expect(parsePlatform(signals({ standaloneMediaQuery: true })).isStandalone).toBe(true)
  })

  it('detects standalone via navigator.standalone (Safari)', () => {
    expect(parsePlatform(signals({ navigatorStandalone: true })).isStandalone).toBe(true)
  })

  it('detects standalone via the ios-app:// referrer', () => {
    expect(parsePlatform(signals({ standaloneReferrer: true })).isStandalone).toBe(true)
  })

  it('is not standalone in a normal tab', () => {
    expect(parsePlatform(signals()).isStandalone).toBe(false)
  })
})

describe('parsePlatform — in-app browsers', () => {
  it('flags Instagram', () => {
    const p = parsePlatform(signals({ userAgent: INSTAGRAM_UA }))
    expect(p.isInAppBrowser).toBe(true)
    expect(p.isIOS).toBe(true)
  })

  it('flags Facebook (FBAN/FBAV tokens)', () => {
    expect(parsePlatform(signals({ userAgent: FACEBOOK_UA })).isInAppBrowser).toBe(true)
  })

  it('does not flag regular Safari', () => {
    expect(parsePlatform(signals({ userAgent: IPHONE_17_UA })).isInAppBrowser).toBe(false)
  })
})

describe('parsePlatform — Chromium / Firefox', () => {
  it('detects Chrome on Android', () => {
    const p = parsePlatform(signals({ userAgent: CHROME_ANDROID_UA, platform: 'Linux armv8l' }))
    expect(p.isChromium).toBe(true)
    expect(p.isIOS).toBe(false)
    expect(p.isFirefoxAndroid).toBe(false)
  })

  it('detects Firefox on Android (and not Chromium)', () => {
    const p = parsePlatform(signals({ userAgent: FIREFOX_ANDROID_UA, platform: 'Linux armv8l' }))
    expect(p.isFirefoxAndroid).toBe(true)
    expect(p.isChromium).toBe(false)
  })

  it('prefers userAgentData brands when available', () => {
    const p = parsePlatform(signals({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      chromiumBrands: ['Chromium', 'Google Chrome', 'Not A(Brand'],
    }))
    expect(p.isChromium).toBe(true)
  })

  it('does not flag macOS Safari as Chromium', () => {
    const p = parsePlatform(signals({ userAgent: MACOS_SAFARI_UA, platform: 'MacIntel' }))
    expect(p.isChromium).toBe(false)
    expect(p.isFirefoxAndroid).toBe(false)
  })
})

describe('alarmBlockerFor', () => {
  const iosTab: PlatformInfo = platformInfo({ isIOS: true, iosVersion: '17.5', iosVersionAtLeast16_4: true })
  const iosInstalled: PlatformInfo = platformInfo({ ...iosTab, isStandalone: true })
  const iosOld: PlatformInfo = platformInfo({ isIOS: true, iosVersion: '15.7', iosVersionAtLeast16_4: false })
  const desktop: PlatformInfo = platformInfo({ isChromium: true })

  it('blocks iOS tabs — push only exists in the installed home-screen app', () => {
    expect(alarmBlockerFor(iosTab, true)).toBe('ios-not-installed')
  })

  it('allows iOS 16.4+ installed apps with a push manager', () => {
    expect(alarmBlockerFor(iosInstalled, true)).toBeNull()
  })

  it('blocks old iOS with the version-specific reason even without a push manager', () => {
    expect(alarmBlockerFor(iosOld, false)).toBe('ios-old-version')
    expect(alarmBlockerFor(iosOld, true)).toBe('ios-old-version')
  })

  it('reports no-push-support on non-iOS platforms without a push manager', () => {
    expect(alarmBlockerFor(desktop, false)).toBe('no-push-support')
  })

  it('allows non-iOS platforms with a push manager', () => {
    expect(alarmBlockerFor(desktop, true)).toBeNull()
  })

  it('reports no-push-support for an installed iOS app whose SW failed to register', () => {
    expect(alarmBlockerFor(iosInstalled, false)).toBe('no-push-support')
  })

  it('treats unknown iOS version in a tab as not-installed', () => {
    const unknown = platformInfo({ isIOS: true, iosVersion: null, iosVersionAtLeast16_4: null })
    expect(alarmBlockerFor(unknown, true)).toBe('ios-not-installed')
  })
})

describe('detectPlatform', () => {
  it('memoizes the result and resetPlatformCache clears it', () => {
    resetPlatformCache()
    const a = detectPlatform()
    const b = detectPlatform()
    expect(a).toBe(b)
    resetPlatformCache()
    const c = detectPlatform()
    expect(c).not.toBe(a)
    expect(c).toEqual(a)
  })
})

describe('detectPlatform — forced debug platforms (?platform=)', () => {
  const originalSearch = window.location.search
  afterEach(() => {
    window.history.replaceState({}, '', originalSearch || '/')
    resetPlatformCache()
  })

  it('?platform=ios forces the iOS result on a non-iOS browser', () => {
    window.history.replaceState({}, '', '/?platform=ios')
    resetPlatformCache()
    const p = detectPlatform()
    expect(p.isIOS).toBe(true)
    expect(p.isStandalone).toBe(false)
    expect(p.iosVersionAtLeast16_4).toBe(true)
    expect(p.isInAppBrowser).toBe(false)
  })

  it('?platform=ios-inapp flags the embedded-browser note', () => {
    window.history.replaceState({}, '', '/?platform=ios-inapp')
    resetPlatformCache()
    expect(detectPlatform().isInAppBrowser).toBe(true)
  })

  it('?platform=ios-legacy reports a pre-16.4 version and blocks alarms', () => {
    window.history.replaceState({}, '', '/?platform=ios-legacy')
    resetPlatformCache()
    const p = detectPlatform()
    expect(p.iosVersion).toBe('15.8')
    expect(p.iosVersionAtLeast16_4).toBe(false)
    expect(alarmBlockerFor(p, true)).toBe('ios-old-version')
  })

  it('ignores unknown ?platform values', () => {
    window.history.replaceState({}, '', '/?platform=samsung-tv')
    resetPlatformCache()
    expect(detectPlatform().isIOS).toBe(false)
  })
})