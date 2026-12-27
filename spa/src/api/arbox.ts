import type {
    ArboxTokens,
    ArboxLoginResponse,
    ArboxScheduleUser,
    ArboxFriendConnection,
    ArboxUserProfile,
    ArboxMembership,
    ArboxMembershipsResponse,
    ArboxProfileResponse,
    ArboxClubLocation,
    ArboxBoxLocationsResponse,
    ArboxLesson,
    ArboxBetweenDatesResponse,
    ArboxWeeklyResponse,
    ArboxBoxMessage,
    ArboxScheduleInvitation,
    ArboxFeedResponse,
    ArboxFeedFriendRequest,
    ArboxMembershipUsage,
    ArboxTranslationsResponse,
    ArboxApiError
} from './types'

export type {
    ArboxTokens,
    ArboxLoginResponse,
    ArboxScheduleUser,
    ArboxFriendConnection,
    ArboxUserProfile,
    ArboxMembership,
    ArboxMembershipsResponse,
    ArboxProfileResponse,
    ArboxClubLocation,
    ArboxBoxLocationsResponse,
    ArboxLesson,
    ArboxBetweenDatesResponse,
    ArboxWeeklyResponse,
    ArboxBoxMessage,
    ArboxScheduleInvitation,
    ArboxFeedResponse,
    ArboxFeedFriendRequest,
    ArboxMembershipUsage,
    ArboxTranslationsResponse,
    ArboxApiError
}

export type ArboxClientConfig = {
    baseUrl?: string
    whiteLabel?: string
    refererName?: string
    version?: string
    getTokens?: () => ArboxTokens | null
    setTokens?: (tokens: ArboxTokens | null) => Promise<void>
}

function normalizeBaseUrl(baseUrl?: string) {
    const raw = baseUrl?.trim()
    if (!raw) return 'https://apiappv2.arboxapp.com'
    return raw.endsWith('/') ? raw.slice(0, -1) : raw
}

async function readBodyTextSafe(res: Response) {
    try {
        return await res.text()
    } catch {
        return undefined
    }
}

function looksLikeJson(text: string | undefined) {
    if (!text) return false
    const t = text.trim()
    return t.startsWith('{') || t.startsWith('[')
}

async function parseJsonLoose<T>(res: Response): Promise<T> {
    const text = await res.text()
    // `messagesCenter/count` in the HAR is literally a number (e.g. "75")
    if (text.trim() && /^[+-]?\d+(\.\d+)?$/.test(text.trim())) {
        return Number(text.trim()) as T
    }
    if (!looksLikeJson(text)) {
        // Some endpoints in the HAR claim text/html but still return JSON at runtime.
        // If it’s not JSON, surface a helpful error with the raw body.
        throw Object.assign(new Error('Response was not JSON'), {
            status: res.status,
            url: res.url,
            bodyText: text,
        } satisfies ArboxApiError)
    }
    return JSON.parse(text) as T
}

function buildHeaders(config: Required<Pick<ArboxClientConfig, 'whiteLabel' | 'refererName' | 'version'>> & { tokens: ArboxTokens | null }) {
    const h: Record<string, string> = {
        accept: 'application/json, text/plain, */*',
        whitelabel: config.whiteLabel,
        referername: config.refererName,
        version: config.version,
    }
    if (config.tokens?.accessToken) h.accesstoken = config.tokens.accessToken
    if (config.tokens?.refreshToken) h.refreshtoken = config.tokens.refreshToken
    return h
}

export function createArboxClient(cfg: ArboxClientConfig = {}) {
    const baseUrl = normalizeBaseUrl(cfg.baseUrl)
    const whiteLabel = cfg.whiteLabel ?? 'Arbox'
    const refererName = cfg.refererName ?? 'app'
    const version = cfg.version ?? '15'
    const getTokens = cfg.getTokens ?? (() => null)
    const setTokens = cfg.setTokens ?? (() => { })

    async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
        const url = `${baseUrl}${path}`
        const tokens = getTokens()
        const headers = new Headers(init.headers)
        for (const [k, v] of Object.entries(buildHeaders({ whiteLabel, refererName, version, tokens }))) {
            if (!headers.has(k)) headers.set(k, v)
        }
        const res = await fetch(url, { ...init, headers })
        if (!res.ok) {
            const bodyText = await readBodyTextSafe(res)
            throw { status: res.status, url, bodyText } satisfies ArboxApiError
        }
        return await parseJsonLoose<T>(res)
    }

    return {
        config: { baseUrl, whiteLabel, refererName, version },

        getAccessToken() { return getTokens()?.accessToken },
        getRefreshToken() { return getTokens()?.refreshToken },

        async whiteLabelProperties() {
            return requestJson<{ data: unknown }>('/api/v2/whiteLabel/properties', { method: 'POST' })
        },

        async login(input: { email: string; password: string }) {
            const res = await requestJson<ArboxLoginResponse>('/api/v2/user/login', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })

            if (res?.data?.token && res?.data?.refreshToken) {
                await setTokens({ accessToken: res.data.token, refreshToken: res.data.refreshToken })
            }
            return res
        },

        async requestMfaCode(input: { type: 'email' | 'phone'; value: string }) {
            // Returns a number (mfa_id)
            return requestJson<number>('/api/v2/mfa', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async loginMfa(input: { type: 'email' | 'phone'; value: string; code: string; id: number }) {
            const res = await requestJson<ArboxLoginResponse>('/api/v2/user/mfa/login', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })

            if (res?.data?.token && res?.data?.refreshToken) {
                await setTokens({ accessToken: res.data.token, refreshToken: res.data.refreshToken })
            }
            return res
        },

        async profile() {
            return requestJson<ArboxProfileResponse>('/api/v2/user/profile', { method: 'GET' })
        },

        async feed() {
            return requestJson<ArboxFeedResponse>('/api/v2/user/feed', { method: 'GET' })
        },

        async messagesCount() {
            // HAR response is plain text (e.g. "75")
            return requestJson<number>('/api/v2/messagesCenter/count', { method: 'GET' })
        },

        async deviceToken(input: { token: string; device_native_token?: string | null }) {
            return requestJson<unknown>('/api/v2/user/deviceToken', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async boxLocations() {
            return requestJson<ArboxBoxLocationsResponse>('/api/v2/boxes/locations', { method: 'GET' })
        },

        async scheduleWeekly(input: { from: string; to: string; locations_box_id: number | null }) {
            return requestJson<ArboxWeeklyResponse>('/api/v2/schedule/weekly', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async scheduleBetweenDates(input: { from: string; to: string; locations_box_id: number | null; boxes_id: number }) {
            return requestJson<ArboxBetweenDatesResponse>('/api/v2/schedule/betweenDates', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async getUserClasses(input: { date: string; locations_box_id: number | null; direction: 'both' | 'next' | 'prev'; boxes_id: number }) {
            return requestJson<ArboxBetweenDatesResponse>('/api/v2/schedule/getUserClasses', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async logout() {
            await setTokens(null)
        },

        async memberships(boxes_id: number) {
            return requestJson<ArboxMembershipsResponse>(`/api/v2/boxes/${boxes_id}/memberships/1/false`, { method: 'GET' })
        },

        async translations(lang: string) {
            // The official app fetches its UI wording from here (HAR);
            // public endpoint, no membership/box context needed.
            return requestJson<ArboxTranslationsResponse>(`/api/v2/translations/${lang}`, { method: 'GET' })
        },

        async subscribeToLesson(input: { schedule_id: number; membership_user_id: number }) {
            return requestJson<{ data: unknown }>('/api/v2/scheduleUser/insert', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...input, extras: { spot: null } }),
            })
        },

        async unsubscribeFromLesson(input: { schedule_user_id: number; schedule_id: number; late_cancel?: boolean }) {
            return requestJson<{ data: unknown }>('/api/v2/scheduleUser/delete', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ late_cancel: false, ...input }),
            })
        },

        async joinStandby(input: { schedule_id: number; membership_user_id: number }) {
            return requestJson<{ data: unknown }>('/api/v2/scheduleStandBy/insert', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...input, extras: { spot: null } }),
            })
        },

        async leaveStandby(input: { schedule_stand_by_id: number }) {
            return requestJson<{ data: unknown }>('/api/v2/scheduleStandBy/delete', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async inviteFriend(input: { schedule_id: number; friend_users_id: number }) {
            return requestJson<string>('/api/v2/userToUser/schedule/invite', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async joinStandbyFromFeed(input: { schedule_id: number; membership_user_id: number }) {
            return requestJson<{ data: unknown }>('/api/v2/scheduleStandBy/insert', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...input, extras: 'feed' }),
            })
        },

        async dismissFeedItem(input: { id: number; action?: string }) {
            // HAR: friend-request cards are deleted with {"id"} alone; the
            // reference app appends "action": "scheduleInvitation" when
            // dismissing lesson invitations. JSON.stringify drops the
            // undefined action, so both shapes match the captures exactly.
            return requestJson<number>('/api/v2/user/feed', {
                method: 'DELETE',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(input),
            })
        },

        async friendConnectionAction(input: { id: number; action: string; profile?: boolean }) {
            // Verified against the HARs: approving from the feed sends
            // {"id": <requester user id>, "action": "approveFriend",
            // "profile": false}. The reference app uses profile: true only
            // when approving from a profile page (different response shape).
            return requestJson<{ data: { id?: number; our_relation?: { status?: number } } }>('/api/v2/friendConnection', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id: input.id, action: input.action, profile: input.profile ?? false }),
            })
        },
    }
}

export type ArboxClient = ReturnType<typeof createArboxClient>

