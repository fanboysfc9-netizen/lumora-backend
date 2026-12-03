export type ActivityEvent = 'chat' | 'study' | 'simulation'
export type ActivitySnapshot = {
  chats: number
  studySessions: number
  simulations: number
}

export type ActivityTracking = {
  enabled: boolean
  snapshot: ActivitySnapshot
}

const CONSENT_COOKIE = 'lumora_activity_consent'
const ACTIVITY_COOKIE = 'lumora_activity'
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180

const emptySnapshot = (): ActivitySnapshot => ({
  chats: 0,
  studySessions: 0,
  simulations: 0
})

function cookieValue(cookieHeader: string, name: string): string | null {
  const entry = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  if (!entry) return null
  try {
    return decodeURIComponent(entry.slice(name.length + 1))
  } catch {
    return null
  }
}

export function readActivityTracking(cookieHeader: string): ActivityTracking {
  const enabled = cookieValue(cookieHeader, CONSENT_COOKIE) === '1'
  if (!enabled) return { enabled: false, snapshot: emptySnapshot() }
  const serialized = cookieValue(cookieHeader, ACTIVITY_COOKIE)
  if (!serialized) return { enabled: true, snapshot: emptySnapshot() }
  try {
    const stored = JSON.parse(serialized) as Partial<ActivitySnapshot>
    const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0
      ? Math.min(Number(value), 1_000_000)
      : 0
    return {
      enabled: true,
      snapshot: {
        chats: count(stored.chats),
        studySessions: count(stored.studySessions),
        simulations: count(stored.simulations)
      }
    }
  } catch {
    return { enabled: true, snapshot: emptySnapshot() }
  }
}

function cookieOptions(isSecure: boolean) {
  return `Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${isSecure ? '; Secure' : ''}`
}

export function consentCookie(enabled: boolean, isSecure: boolean): string {
  return `${CONSENT_COOKIE}=${enabled ? '1' : '0'}; ${cookieOptions(isSecure)}`
}

export function activityCookie(snapshot: ActivitySnapshot, isSecure: boolean): string {
  return `${ACTIVITY_COOKIE}=${encodeURIComponent(JSON.stringify(snapshot))}; ${cookieOptions(isSecure)}`
}

export function recordActivity(snapshot: ActivitySnapshot, event: ActivityEvent): ActivitySnapshot {
  const field = event === 'chat' ? 'chats' : event === 'study' ? 'studySessions' : 'simulations'
  return {
    ...snapshot,
    [field]: Math.min(snapshot[field] + 1, 1_000_000)
  }
}

export function setActivityTrackingConsent(enabled: boolean): ActivitySnapshot {
  const secure = window.location.protocol === 'https:'
  if (enabled) {
    const snapshot = emptySnapshot()
    document.cookie = consentCookie(true, secure)
    document.cookie = activityCookie(snapshot, secure)
    return snapshot
  }
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure ? '; Secure' : ''}`
  document.cookie = `${ACTIVITY_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure ? '; Secure' : ''}`
  return emptySnapshot()
}

export function recordBrowserActivity(event: ActivityEvent): ActivitySnapshot | null {
  const tracking = readActivityTracking(document.cookie)
  if (!tracking.enabled) return null
  const snapshot = recordActivity(tracking.snapshot, event)
  document.cookie = activityCookie(snapshot, window.location.protocol === 'https:')
  return snapshot
}
