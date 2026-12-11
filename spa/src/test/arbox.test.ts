// Integration tests: the real spa client talking to the real mock server.
// Component state-matrix tests live in src/ui/__tests__ (stub client).
import { describe, it, expect, beforeEach } from 'vitest'
import { makeClient, resetMock, weekLessons, currentWeekRange } from './helpers'

beforeEach(resetMock)

describe('auth flows', () => {
  it('logs in with email + password', async () => {
    const res = await makeClient().login({ email: 'demo@suparbox.mock', password: 'whatever' })
    expect(res.data?.token).toBeTruthy()
    expect(res.data?.refreshToken).toBeTruthy()
    expect(res.data?.full_name).toBeTruthy()
  })

  it('requests an MFA code and logs in with it', async () => {
    const client = makeClient()
    const id = await client.requestMfaCode({ type: 'email', value: 'demo@suparbox.mock' })
    expect(typeof id).toBe('number')
    const res = await client.loginMfa({ type: 'email', value: 'demo@suparbox.mock', code: '1234', id })
    expect(res.data?.token).toBeTruthy()
  })

  it('rejects a bad MFA session with a friendly 400', async () => {
    const client = makeClient()
    await expect(
      client.loginMfa({ type: 'email', value: 'x@y.z', code: '1234', id: 999999 })
    ).rejects.toMatchObject({ status: 400 })
  })

  it('rejects unauthenticated requests with 401', async () => {
    const client = makeClient(null)
    await expect(client.profile()).rejects.toMatchObject({ status: 401 })
  })
})

describe('schedule + booking lifecycle', () => {
  it('returns active lessons with real-API field shapes', async () => {
    const lessons = await weekLessons()
    expect(lessons.length).toBeGreaterThan(0)
    for (const l of lessons) {
      expect(l.status).toBe('active')
      expect(l.time).toMatch(/^\d{2}:\d{2}$/)
      expect(typeof l.user_booked).toBe('number')
      expect(typeof l.user_in_standby).toBe('number')
    }
  })

  it('book → double-book error → leave → rebook', async () => {
    const client = makeClient()
    const { from, to } = currentWeekRange()
    const { data: lessons } = await client.scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    const open = lessons.find((l) => (l.free ?? 0) > 0 && l.user_booked === 0 && l.user_in_standby === 0)
    expect(open).toBeDefined()

    // book
    await client.subscribeToLesson({ schedule_id: open!.id, membership_user_id: 7001 })
    let refetched = await weekLessons()
    const bookedLesson = refetched.find((l) => l.id === open!.id)
    expect(bookedLesson!.user_booked).not.toBe(0) // real semantics: schedule-user id

    // double book → 400 with messageToUser array
    await expect(
      client.subscribeToLesson({ schedule_id: open!.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 400 })

    // leave
    await client.unsubscribeFromLesson({ schedule_user_id: bookedLesson!.user_booked as number, schedule_id: open!.id })
    refetched = await weekLessons()
    expect(refetched.find((l) => l.id === open!.id)!.user_booked).toBe(0)
  })

  it('joining a full class errors and standby join/leave works', async () => {
    const client = makeClient()
    const { from, to } = currentWeekRange()
    const { data: lessons } = await client.scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    const fullLesson = lessons.find((l) => (l.free ?? 0) === 0 && l.user_in_standby === 0)
    expect(fullLesson).toBeDefined()

    await expect(
      client.subscribeToLesson({ schedule_id: fullLesson!.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 400 })

    await client.joinStandby({ schedule_id: fullLesson!.id, membership_user_id: 7001 })
    let refetched = await weekLessons()
    const onStandby = refetched.find((l) => l.id === fullLesson!.id)!
    expect(onStandby.user_in_standby).not.toBe(0)
    const standbyEntry = (onStandby.schedule_stand_by ?? []).find((s: any) => s.id === onStandby.user_in_standby)
    expect(standbyEntry).toBeDefined()

    await client.leaveStandby({ schedule_stand_by_id: onStandby.user_in_standby as number })
    refetched = await weekLessons()
    expect(refetched.find((l) => l.id === fullLesson!.id)!.user_in_standby).toBe(0)
  })

  it('getUserClasses returns only booked lessons after booking', async () => {
    const client = makeClient()
    const { from, to } = currentWeekRange()
    const { data: lessons } = await client.scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    const open = lessons.find((l) => (l.free ?? 0) > 0 && l.user_booked === 0)!
    await client.subscribeToLesson({ schedule_id: open.id, membership_user_id: 7001 })

    const { data: mine } = await client.getUserClasses({
      date: new Date().toISOString().slice(0, 10),
      locations_box_id: null,
      direction: 'both',
      boxes_id: 1,
    })
    expect(mine.some((l) => l.id === open.id)).toBe(true)
    expect(mine.every((l) => l.user_booked !== 0)).toBe(true)
  })
})

describe('feed, memberships and misc endpoints', () => {
  it('fetches profile, memberships, locations and feed', async () => {
    const client = makeClient()
    const profile = await client.profile()
    expect(profile.data?.full_name).toBeTruthy()

    const memberships = await client.memberships(1)
    expect(Array.isArray(memberships.data ?? memberships)).toBe(true)

    const locations = await client.boxLocations()
    expect(locations.data ?? locations).toBeTruthy()

    const feed = await client.feed()
    expect(feed).toBeTruthy()
  })

  it('dismisses a feed item', async () => {
    const client = makeClient()
    const feed = await client.feed()
    const firstId = feed?.boxMessage?.[0]?.id ?? feed?.topPriority?.items?.[0]?.schedule_id
    if (firstId == null) return // nothing to dismiss in pristine state
    const res = await client.dismissFeedItem({ id: firstId })
    expect(res).toBeDefined()
  })

  it('inviteFriend accepts the loose "ok" JSON body', async () => {
    const client = makeClient()
    const { from, to } = currentWeekRange()
    const { data: lessons } = await client.scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    const booked = lessons.find((l) => l.user_booked !== 0) ?? lessons[0]
    const res = await client.inviteFriend({ schedule_id: booked.id, friend_users_id: 77 })
    expect(res).toBeDefined()
  })
})