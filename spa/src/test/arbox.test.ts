// Integration tests: the real spa client talking to the real mock server.
// Component state-matrix tests live in src/ui/__tests__ (stub client).
import { describe, it, expect, beforeEach } from 'vitest'
import { makeClient, resetMock, weekLessons, currentWeekRange, setBehavior, getBehaviors, isTrapLesson, MOCK_URL } from './helpers'
import { extractFeedFriendRequests, extractFeedBoxMessages, friendRequestRequesterId } from '../api/feed'
import type { ArboxLesson } from '../api/types'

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
    const open = lessons.find((l) => (l.free ?? 0) > 0 && l.user_booked === 0 && l.user_in_standby === 0 && !isTrapLesson(l))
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
    const fullLesson = lessons.find((l) => (l.free ?? 0) === 0 && l.user_in_standby === 0 && !isTrapLesson(l))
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
    const open = lessons.find((l) => (l.free ?? 0) > 0 && l.user_booked === 0 && !isTrapLesson(l))!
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

describe('friend requests (feed notifications + friendConnection)', () => {
  it('serves an incoming friend request in the feed notifications section', async () => {
    const feed = await makeClient().feed()
    const reqs = extractFeedFriendRequests(feed)
    expect(reqs).toHaveLength(1)
    expect(reqs[0].action).toBe('friendRequest')
    expect(reqs[0].friend_connection?.status).toBe(0)
    expect(friendRequestRequesterId(reqs[0], 42)).toBe(79)
  })

  it('approves a friend request and resolves the feed card', async () => {
    const client = makeClient()
    const req = extractFeedFriendRequests(await client.feed())[0]
    const res = await client.friendConnectionAction({
      id: friendRequestRequesterId(req, 42)!,
      action: 'approveFriend',
      profile: false,
    })
    expect(res.data?.our_relation?.status).toBe(1)
    // The mock marks the embedded card approved, so the parser filters it out
    // even if the card-delete call never happens.
    expect(extractFeedFriendRequests(await client.feed())).toHaveLength(0)
    // The new friend shows up in the profile's friend list.
    const profile = await client.profile()
    const rel = (profile.data?.friend_connection ?? []).find(
      (fc) => fc.users_id === 79 || fc.friend_users_id === 79,
    )
    expect(rel?.status).toBe(1)
  })

  it('dismisses a friend request card — the official "decline"', async () => {
    const client = makeClient()
    const req = extractFeedFriendRequests(await client.feed())[0]
    await client.dismissFeedItem({ id: req.id })
    expect(extractFeedFriendRequests(await client.feed())).toHaveLength(0)
    // There is no decline action: no relation is created server-side and the
    // request stays pending for the requester.
    const profile = await client.profile()
    expect((profile.data?.friend_connection ?? []).some((fc) => fc.users_id === 79)).toBe(false)
  })

  it('rejects unsupported friendConnection actions', async () => {
    await expect(
      makeClient().friendConnectionAction({ id: 79, action: 'declineFriend', profile: false }),
    ).rejects.toThrow()
  })

  it('merges the legacy boxMessage array with section boxMessage items (optimistic news guess)', async () => {
    const feed = await makeClient().feed()
    const msgs = extractFeedBoxMessages(feed)
    expect(msgs.map((m) => m.id)).toContain(104) // the sectioned item
    expect(msgs.length).toBe((feed.boxMessage ?? []).length + 1)
  })
})

describe('baked-in trap lessons (guaranteed failure modes)', () => {
  // Traps live on each Sunday (dayIndex 6, 13, 20, 27 of the Monday-anchored
  // grid). Fetch two weeks past the current Sunday-start week to reach them.
  async function trapLessons() {
    const { from } = currentWeekRange()
    const to = new Date(new Date(from).getTime() + 20 * 86400000).toISOString()
    const { data: lessons } = await makeClient().scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    return lessons.filter(isTrapLesson)
  }
  const byName = (lessons: ArboxLesson[], name: string) =>
    lessons.find((l) => l.box_categories?.name === name)

  it('every trap lesson is served in the schedule with a recognizable name', async () => {
    const traps = await trapLessons()
    expect(traps.length).toBeGreaterThanOrEqual(4)
    expect(byName(traps, 'Trap: Shows Space, Says Full')).toBeDefined()
    expect(byName(traps, 'Trap: Cannot Cancel')).toBeDefined()
    expect(byName(traps, 'Trap: Waitlist Broken')).toBeDefined()
    expect(byName(traps, 'Trap: Rate Limited')).toBeDefined()
  })

  it('Shows-Space trap rejects the join even though free > 0', async () => {
    const traps = await trapLessons()
    const lesson = byName(traps, 'Trap: Shows Space, Says Full')!
    expect((lesson.free ?? 0)).toBeGreaterThan(0) // the whole point: looks joinable
    await expect(
      makeClient().subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 400 })
  })

  it('Cannot-Cancel trap rejects leaving a booked lesson', async () => {
    const traps = await trapLessons()
    const booked = traps.find((l) => l.box_categories?.name === 'Trap: Cannot Cancel' && l.user_booked !== 0)
    expect(booked).toBeDefined() // pre-booked by the mock's initial state
    await expect(
      makeClient().unsubscribeFromLesson({ schedule_user_id: booked!.user_booked as number, schedule_id: booked!.id })
    ).rejects.toMatchObject({ status: 400 })
  })

  it('Waitlist-Broken trap rejects joining standby on a full lesson', async () => {
    const traps = await trapLessons()
    const lesson = byName(traps, 'Trap: Waitlist Broken')!
    expect(lesson.free).toBe(0)
    await expect(
      makeClient().joinStandby({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 500 })
  })

  it('Rate-Limited trap rejects subscribing with 429', async () => {
    const traps = await trapLessons()
    const lesson = byName(traps, 'Trap: Rate Limited')!
    await expect(
      makeClient().subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 429 })
  })

  it('inviting the trap friend (Tamar) always fails with 500', async () => {
    const traps = await trapLessons()
    await expect(
      makeClient().inviteFriend({ schedule_id: traps[0].id, friend_users_id: 78 })
    ).rejects.toMatchObject({ status: 500 })
  })

  it('GET /__test/traps lists the traps for discovery', async () => {
    const res = await fetch(`${MOCK_URL}/__test/traps`)
    const body = await res.json()
    expect(Array.isArray(body.traps)).toBe(true)
    expect(body.traps.length).toBeGreaterThanOrEqual(4)
    expect(body.traps[0]).toMatchObject({ id: expect.any(Number), category: expect.stringContaining('Trap:') })
  })
})

describe('forced behaviors (mock test controls)', () => {
  async function openLesson() {
    const { from, to } = currentWeekRange()
    const { data: lessons } = await makeClient().scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: 1 })
    return lessons.find((l) => (l.free ?? 0) > 0 && l.user_booked === 0 && !isTrapLesson(l))!
  }

  it('forces the next subscribe to fail, then consumes the behavior', async () => {
    const lesson = await openLesson()
    await setBehavior({ op: 'subscribe', status: 429, message: 'Mock-forced rate limit.' })

    const client = makeClient()
    await expect(
      client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 429 })

    // one-shot by default: the next attempt succeeds normally
    const res = await client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    expect(res).toBeDefined()
  })

  it('times > 1 keeps forcing until exhausted', async () => {
    const lesson = await openLesson()
    await setBehavior({ op: 'subscribe', status: 500, times: 2 })

    const client = makeClient()
    await expect(
      client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 500 })
    expect(await getBehaviors()).toHaveLength(1) // one left
    await expect(
      client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
    ).rejects.toMatchObject({ status: 500 })
    expect(await getBehaviors()).toHaveLength(0) // exhausted
    await client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 }) // succeeds
  })

  it('forced errors carry the Arbox messageToUser shape', async () => {
    const lesson = await openLesson()
    await setBehavior({ op: 'subscribe', status: 400, message: 'Class full by force.' })
    const client = makeClient()
    try {
      await client.subscribeToLesson({ schedule_id: lesson.id, membership_user_id: 7001 })
      throw new Error('should have rejected')
    } catch (e) {
      const err = e as { bodyText?: string }
      expect(err.bodyText).toContain('Class full by force.')
      expect(JSON.parse(err.bodyText!).error.messageToUser[0].message).toBe('Class full by force.')
    }
  })

  it('rejects unknown ops and clears via reset', async () => {
    const res = await fetch(`${MOCK_URL}/__test/behavior`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'fly' }),
    })
    expect(res.status).toBe(400)

    await setBehavior({ op: 'invite', status: 429 })
    expect(await getBehaviors()).toHaveLength(1)
    await resetMock()
    expect(await getBehaviors()).toHaveLength(0)
  })
})