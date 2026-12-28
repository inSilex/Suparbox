/**
 * Google Calendar OAuth utilities (frontend only).
 * Token refresh logic is shared via tokenRefresh.ts.
 */

import type { GoogleTokens } from './tokenRefresh'
export { refreshAccessToken, isTokenFresh } from './tokenRefresh'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const REDIRECT_PATH = ''

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  // calendar.app.created also covers event CRUD on the app-created calendar,
  // so the broader calendar.events scope is not requested.
  'https://www.googleapis.com/auth/calendar.app.created',
].join(' ')

/** Generate a random code verifier for PKCE. */
export function generateCodeVerifier(): string {
  const array = new Uint32Array(56 / 2)
  window.crypto.getRandomValues(array)
  return Array.from(array, (dec) => ('0' + dec.toString(16)).slice(-2)).join('')
}

/** Generate a PKCE code challenge from a verifier. */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(digest))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Build the Google OAuth authorization URL. */
export function buildAuthUrl(
  clientId: string,
  codeChallenge: string,
  redirectUri = window.location.origin + REDIRECT_PATH
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  })
  return `${GOOGLE_AUTH_URL}?${params}`
}

/** Exchange an OAuth authorization code for an access token. */
export async function exchangeCodeForToken(
  code: string,
  verifier: string,
  clientId: string,
  clientSecret: string
): Promise<GoogleTokens> {
  const redirectUri = window.location.origin + REDIRECT_PATH

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: verifier,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error_description || 'Token exchange failed')
  }

  const data = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiry: Date.now() + (data.expires_in ?? 3600) * 1000,
  }
}

/** Build the Google OAuth authorization URL for service worker / edge contexts. */
export function buildAuthUrlForWorker(
  clientId: string,
  codeChallenge: string,
  redirectUri: string = window.location.origin + REDIRECT_PATH
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  })
  return `${GOOGLE_AUTH_URL}?${params}`
}
