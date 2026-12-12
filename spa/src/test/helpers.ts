// Shared helpers for tests that talk to the mock Arbox server.
import { createArboxClient, type ArboxTokens } from '../api/arbox'
import type { ArboxLesson } from '../api/types'

export const MOCK_URL = process.env.MOCK_ARBOX_URL || 'http://127.0.0.1:8790'

/** Fresh client with a fake token (the mock accepts any accesstoken value). */
export function makeClient(tokens: ArboxTokens | null = { accessToken: 'test-token', refreshToken: 'test-refresh' }) {
  return createArboxClient({ baseUrl: MOCK_URL, getTokens: () => tokens })
}

/** Reset the mock server to pristine placebo state. Call in beforeEach. */
export async function resetMock() {
  const res = await fetch(`${MOCK_URL}/__test/reset`, { method: 'POST' })
  if (!res.ok) throw new Error(`Mock reset failed: ${res.status}`)
}

/**
 * Force the next N calls of an action to fail on the mock server (test control).
 * ops: subscribe | unsubscribe | joinStandby | leaveStandby | invite
 */
export async function setBehavior(behavior: { op: string; status?: number; message?: string; times?: number }) {
  const res = await fetch(`${MOCK_URL}/__test/behavior`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(behavior),
  })
  if (!res.ok) throw new Error(`Mock behavior set failed: ${res.status}`)
}

/** Current forced behaviors on the mock server. */
export async function getBehaviors(): Promise<Array<{ op: string; status: number; message: string; times: number }>> {
  const res = await fetch(`${MOCK_URL}/__test/behavior`)
  const json = await res.json()
  return json.data
}

function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Current week range in the same format the SPA sends (local Sunday 00:00 → Saturday 23:59, as ISO). */
export function currentWeekRange() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  start.setDate(start.getDate() - start.getDay()) // Sunday
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return { from: start.toISOString(), to: end.toISOString() }
}

/** All lessons in the current week, straight from the mock. */
export async function weekLessons(): Promise<ArboxLesson[]> {
  const client = makeClient()
  const { from, to } = currentWeekRange()
  const res = await client.scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
  return res.data
}

/**
 * True for baked-in "trap" lessons (category starts with "Trap:"). These are
 * deliberately unrealistic failure-mode fixtures; tests must exclude them when
 * hunting for natural lessons (see mock-server/src/data.js TRAP_DEFS).
 */
export function isTrapLesson(l: ArboxLesson): boolean {
  return (l.box_categories?.name ?? '').startsWith('Trap:')
}

export function nextFutureDay(offsetDays = 1): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return isoDate(d)
}