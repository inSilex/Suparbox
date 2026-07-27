export type NotificationCapability = 'native' | 'requires-pwa' | 'unsupported'

let cachedResult: NotificationCapability | null = null

export async function detectNotificationCapabilities(): Promise<NotificationCapability> {
  if (cachedResult) return cachedResult

  if (typeof Notification === 'undefined') {
    cachedResult = 'unsupported'
    return cachedResult
  }

  const hasPushManager = (() => {
    try {
      return !!window.navigator.serviceWorker?.getRegistration()
    } catch {
      return false
    }
  })()

  if (!hasPushManager) {
    cachedResult = 'unsupported'
    return cachedResult
  }

  const permission = Notification.permission
  if (permission === 'granted') {
    cachedResult = 'native'
    return cachedResult
  }

  if (permission === 'denied') {
    cachedResult = 'requires-pwa'
    return cachedResult
  }

  try {
    const result = await Notification.requestPermission()
    cachedResult = result === 'granted' ? 'native' : 'requires-pwa'
    return cachedResult
  } catch {
    cachedResult = 'unsupported'
    return cachedResult
  }
}

export function getNotificationStatus(): NotificationCapability {
  if (typeof Notification === 'undefined') return 'unsupported'
  if (Notification.permission === 'granted') return 'native'
  if (Notification.permission === 'denied') return 'requires-pwa'
  return 'requires-pwa' // prompt state means we need PWA install first
}

export function isDesktop(): boolean {
  const nav = navigator as any
  if (nav?.userAgentData?.brands) {
    const brands = nav.userAgentData.brands as Array<{ brand: string; version: string }>
    const isMobileBrand = brands.some(b => b.brand.toLowerCase().includes('android') || b.brand.toLowerCase().includes('mobile'))
    if (isMobileBrand) return false
  }

  const hasFinePointer = window.matchMedia('(pointer: fine)').matches
  const isLargeScreen = window.innerWidth > 768
  return hasFinePointer && isLargeScreen
}
