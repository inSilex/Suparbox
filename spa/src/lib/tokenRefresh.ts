/**
 * Shared Google Calendar token refresh utilities.
 * Works in both browser (frontend) and service worker contexts.
 */

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'

export type GoogleTokens = {
  accessToken: string
  refreshToken?: string
  expiry?: number
}

/** Refresh an expired access token using a stored refresh token. */
export async function refreshAccessToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string
): Promise<GoogleTokens> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    // Attach the OAuth error code (e.g. 'invalid_grant' = the refresh token is
    // permanently dead) so callers can decide whether to clear stored session.
    const e = new Error(err?.error_description || 'Token refresh failed') as Error & { code?: string; status?: number }
    e.code = err?.error
    e.status = res.status
    throw e
  }

  const data = await res.json() as { access_token: string; expires_in?: number; refresh_token?: string }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiry: Date.now() + (data.expires_in ?? 3600) * 1000,
  }
}

/** Check if a token is still fresh (with 5-minute buffer). */
export function isTokenFresh(expiry?: number): boolean {
  if (!expiry) return false
  const now = Date.now()
  const bufferMs = 5 * 60 * 1000
  return now < expiry - bufferMs
}
