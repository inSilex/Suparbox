// Platform detection for the install / lesson-alarm UI.
//
// Deliberately dependency-free — the whole point of this module is to avoid a
// UA-parsing library. The tricky cases, with sources:
//
// - iPadOS 13+ Safari reports a macOS user agent AND platform ("MacIntel"),
//   identical to a real Mac. The reliable tell is touch support: iPads report
//   navigator.maxTouchPoints > 0, Macs report 0.
//   https://stackoverflow.com/q/57765958
// - "Running as an installed app": the `display-mode: standalone` media query,
//   plus Safari's non-standard navigator.standalone and the ios-app:// referrer
//   that standalone home-screen web apps carry.
// - beforeinstallprompt (Chromium-only) cannot be predicted from the platform;
//   the app captures the event when it fires (see useInstallPrompt in App.tsx).
// - Web push requirements (https://webkit.org/blog/13878/ and Apple's
//   "Sending web push notifications in web apps and browsers"):
//     * iOS/iPadOS 16.4+: push works ONLY from a home-screen web app, the
//       permission prompt only appears after launching from the icon, and the
//       request must follow a user gesture (our alarm toggle qualifies).
//     * macOS Safari 16+: push works in ordinary web pages — no install needed.
//     * Chrome/Firefox (desktop + Android): push works in tabs; installing is
//       optional (nicer standalone experience).
//     * iOS < 16.4: no web push at all.

export interface PlatformInfo {
  /** iPhone/iPad/iPod, including iPadOS 13+ masquerading as macOS. */
  isIOS: boolean
  /** Running as an installed PWA / home-screen web app. */
  isStandalone: boolean
  /** Parsed OS version for iOS devices ("16.4"); null when unknown. */
  iosVersion: string | null
  /** null when the version could not be parsed. */
  iosVersionAtLeast16_4: boolean | null
  /** Opened inside Instagram/Facebook/etc.'s embedded browser. */
  isInAppBrowser: boolean
  /** Chrome, Edge, Opera, Samsung Internet, Brave… (Chromium family). */
  isChromium: boolean
  /** Firefox on Android — manual "Add to Home screen", no install prompt. */
  isFirefoxAndroid: boolean
}

export interface PlatformSignals {
  userAgent: string
  platform: string
  maxTouchPoints: number
  standaloneMediaQuery: boolean
  navigatorStandalone: boolean
  standaloneReferrer: boolean
  /** Names from navigator.userAgentData.brands; null when unavailable. */
  chromiumBrands: string[] | null
}

const IOS_PLATFORM_VALUES = ['iPad Simulator', 'iPhone Simulator', 'iPod Simulator', 'iPad', 'iPhone', 'iPod']

// Social-app webview tokens. Facebook ships several (FBAN/FBAV/FB_IAB/FBIOS),
// TikTok appears as "TikTok" or its old bundle name "musical_ly", WeChat as
// "MicroMessenger". These are the browsers where service workers may not
// register at all and the user must be told to open Safari/a real browser.
const IN_APP_BROWSER_RE = /\bFBAN\/|FBAV\/|FB_IAB\/|FBIOS\b|Instagram|\bTikTok\b|musical_ly|\bLine\/|MicroMessenger|Snapchat|\bTelegram\b|LinkedInApp/

const IOS_PUSH_MIN_MAJOR = 16
const IOS_PUSH_MIN_MINOR = 4

/**
 * Pure detection from explicit signals — the testable core. detectPlatform()
 * below collects the real values and delegates here.
 */
export function parsePlatform(s: PlatformSignals): PlatformInfo {
  const ua = s.userAgent

  // Classic iOS UAs either carry the device in navigator.platform (or its
  // simulators) or an "iPhone/iPad/iPod" token in the UA string itself.
  const classicIOS = IOS_PLATFORM_VALUES.includes(s.platform) || /\biP(hone|ad|od)/.test(ua)
  // iPadOS 13+ "Request Desktop Website" (the default since then): macOS UA +
  // MacIntel platform — but the hardware still reports touch points. A real
  // Mac reports maxTouchPoints === 0.
  const ipadOSMasquerade = s.platform === 'MacIntel' && s.maxTouchPoints > 0
  const isIOS = classicIOS || ipadOSMasquerade

  const isStandalone = s.standaloneMediaQuery || s.navigatorStandalone || s.standaloneReferrer

  // Version parsing: iPhone/iPad mobile UAs carry "OS 16_4 like Mac OS X";
  // iPadOS masquerading as macOS carries its version in "Version/16.4"
  // (the same token macOS Safari uses — safe here because we already know
  // the device is an iPad from the touch-point check).
  let iosVersion: string | null = null
  if (isIOS) {
    const mobile = ua.match(/\bOS (\d+)[_.](\d+)/)
    const desktop = ua.match(/\bVersion\/(\d+)(?:[_.](\d+))?/)
    const m = mobile ?? desktop
    if (m) iosVersion = `${m[1]}.${m[2] ?? '0'}`
  }

  let iosVersionAtLeast16_4: boolean | null = null
  if (iosVersion) {
    const [maj, min] = iosVersion.split('.').map(Number)
    iosVersionAtLeast16_4 =
      maj > IOS_PUSH_MIN_MAJOR || (maj === IOS_PUSH_MIN_MAJOR && min >= IOS_PUSH_MIN_MINOR)
  }

  // userAgentData exists only in Chromium — when present it's the most
  // reliable signal; otherwise fall back to UA tokens. Note: iOS Chrome
  // (CriOS) does NOT match this — every iOS browser is WebKit underneath and
  // the isIOS branch takes precedence everywhere.
  const isChromium = s.chromiumBrands
    ? s.chromiumBrands.some(b => /chromium|chrome|edge|opera|samsung|brave/i.test(b))
    : /Chrome\/|Chromium\/|Edg\/|OPR\/|SamsungBrowser\//.test(ua)

  const isAndroid = /\bAndroid\b/i.test(ua)
  const isFirefoxAndroid = isAndroid && /\bFirefox\//i.test(ua) && !isChromium

  return {
    isIOS,
    isStandalone,
    iosVersion,
    iosVersionAtLeast16_4,
    isInAppBrowser: IN_APP_BROWSER_RE.test(ua),
    isChromium,
    isFirefoxAndroid,
  }
}

let cached: PlatformInfo | null = null

/**
 * Debug seam: `?platform=ios` (also `ios-inapp`, `ios-legacy`) forces the
 * iOS detection result so the install dialog and the iOS alarm gating can be
 * previewed on any device — no iPhone required. Unset (or unknown) value =
 * real detection. Read once per page load, since detection is memoized.
 */
const FORCED_PLATFORMS: Record<string, Partial<PlatformInfo>> = {
  ios: { isIOS: true, isStandalone: false, iosVersion: '17.0', iosVersionAtLeast16_4: true, isInAppBrowser: false },
  'ios-inapp': { isIOS: true, isStandalone: false, iosVersion: '17.0', iosVersionAtLeast16_4: true, isInAppBrowser: true },
  'ios-legacy': { isIOS: true, isStandalone: false, iosVersion: '15.8', iosVersionAtLeast16_4: false, isInAppBrowser: false },
}

function applyForcedPlatform(parsed: PlatformInfo): PlatformInfo {
  let name: string | null = null
  try {
    name = new URLSearchParams(window.location.search).get('platform')
  } catch {
    return parsed // no URL access (non-browser environment)
  }
  const forced = name ? FORCED_PLATFORMS[name] : undefined
  return forced ? { ...parsed, ...forced } : parsed
}

/** Collect the real browser signals and parse them (memoized). */
export function detectPlatform(): PlatformInfo {
  if (cached) return cached

  const nav = navigator as any
  let brands: string[] | null = null
  try {
    brands = nav.userAgentData?.brands?.map((b: { brand: string }) => b.brand) ?? null
  } catch {
    brands = null
  }
  let standaloneMedia = false
  try {
    standaloneMedia = window.matchMedia?.('(display-mode: standalone)')?.matches === true
  } catch {
    standaloneMedia = false
  }

  cached = applyForcedPlatform(parsePlatform({
    userAgent: nav.userAgent ?? '',
    platform: nav.platform ?? '',
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standaloneMediaQuery: standaloneMedia,
    navigatorStandalone: nav.standalone === true,
    standaloneReferrer: typeof document !== 'undefined' && /^ios-app:\/\//.test(document.referrer),
    chromiumBrands: brands,
  }))
  return cached
}

/** Test seam: drop the memoized detection result. */
export function resetPlatformCache(): void {
  cached = null
}

/**
 * Why a lesson alarm cannot be enabled on this platform right now, if it can't.
 * null = proceed with the normal permission/subscribe flow.
 *
 * Order matters: on an old iOS device pushManager is missing anyway, but the
 * version-specific message ("needs iOS 16.4+") is more actionable than the
 * generic "unsupported browser".
 */
export type AlarmBlocker = 'ios-old-version' | 'ios-not-installed' | 'no-push-support' | null

export function alarmBlockerFor(platform: PlatformInfo, pushManagerAvailable: boolean): AlarmBlocker {
  if (platform.isIOS) {
    // iOS 16.4 is when home-screen web apps gained web push at all.
    if (platform.iosVersionAtLeast16_4 === false) return 'ios-old-version'
    // 16.4+: push (and the permission prompt) only exist inside the installed
    // home-screen web app — a Safari tab cannot subscribe.
    if (!platform.isStandalone) return 'ios-not-installed'
    if (!pushManagerAvailable) return 'no-push-support'
    return null
  }
  if (!pushManagerAvailable) return 'no-push-support'
  return null
}