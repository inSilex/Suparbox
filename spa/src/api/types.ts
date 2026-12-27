export type ArboxTokens = {
    accessToken: string
    refreshToken: string
}

export type ArboxLoginResponse = {
    data: {
        id: number
        email: string
        first_name: string
        last_name: string
        language: string
        image: string
        token: string
        refreshToken: string
        is_user: boolean
        full_name?: string
        full_name_shorten?: string
        last_name_shorten?: string
    }
}

export type ArboxScheduleUser = {
    id: number
    first_name: string
    last_name: string
    full_name?: string | null
    image?: string | null
    is_user: boolean
}

export type ArboxFriendConnection = {
    id: number
    users_id: number
    friend_users_id: number
    status: number
    user?: {
        id: number
        first_name: string
        last_name: string
        full_name?: string
        full_name_shorten?: string
        last_name_shorten?: string
        image?: string | null
        is_user: boolean
        users_boxes_active?: Array<{
            box_fk: number
            box?: { id: number; name?: string }
        }> | null
    } | null
    friend_user?: {
        id: number
        first_name: string
        last_name: string
        full_name?: string
        full_name_shorten?: string
        last_name_shorten?: string
        image?: string | null
        is_user: boolean
        users_boxes_active?: Array<{
            box_fk: number
            box?: { id: number; name?: string }
        }> | null
    } | null
}

export type ArboxUserProfile = {
    id: number
    email: string
    first_name: string
    last_name: string
    full_name?: string
    full_name_shorten?: string
    last_name_shorten?: string
    is_user?: boolean
    language: string
    image: string
    phone: string | null
    gender: string | null
    birthday: string | null
    last_login: string | null
    time_format_preferred?: string | null
    boxes?: number[] | null
    locations?: number[] | null
    activeLocationsBox?: number[] | null
    friend_connection?: ArboxFriendConnection[] | null
    users_boxes?: Array<{
        box_fk?: number
        locations_box_fk?: number
        box?: {
            id: number
            name?: string
        }
        locations_box?: {
            id: number
            location?: string
        }
    }> | null
}

export type ArboxMembership = {
    id: number
    user_fk: number
    box_fk: number
    active: number
    mt_type?: string | null
    start?: string | null
    end?: string | null
    membership_types?: {
        id: number
        name: string
        type?: string | null
        show_in_app?: number | boolean | null
        [k: string]: unknown
    } | null
    [k: string]: unknown
}

export type ArboxMembershipsResponse = {
    data: ArboxMembership[]
}

// One membership item from the feed's `memberships` section (HAR
// 2026-11-29 / 2026-12-13). The memberships endpoint itself does NOT
// carry the monthly quota fields — they only arrive with the feed.
export type ArboxMembershipUsage = {
    id: number
    leftUnit?: number | null
    totalSessions?: number | null
    displayedEndDate?: string | null
    frequencyDetails?: {
        start?: string | null
        end?: string | null
        frequency?: number | null
        total_frequency?: number | null
        [k: string]: unknown
    } | null
    classCounts?: {
        past_schedules?: number | null
        future_schedules?: number | null
        late_cancel_schedules?: number | null
        [k: string]: unknown
    } | null
    [k: string]: unknown
}

// GET /api/v2/translations/<lang> — the official app fetches its UI
// wording from here at startup (HAR); the string namespaces are plain
// key/value maps.
export type ArboxTranslationsResponse = {
    hash?: string
    default?: Record<string, string>
    [k: string]: unknown
}

export type ArboxProfileResponse = {
    data: ArboxUserProfile
}

export type ArboxClubLocation = {
    id: number
    name: string
    address?: string | null
    city?: string | null
    country?: string | null
    phone?: string | null
    email?: string | null
    website?: string | null
    cloudinary_image?: string | null
    external_url_id?: string | number | null
}

export type ArboxBoxLocationsResponse = {
    data: ArboxClubLocation[]
}

export type ArboxLesson = {
    id: number
    date: string // YYYY-MM-DD
    time: string // HH:mm:ss-ish (as returned)
    end_time?: string | null
    date_time?: { date: string; timezone?: string } | null
    day_of_week?: number | null
    coach_fk: number | null
    second_coach_fk?: number | null
    box_fk: number
    locations_box_fk: number | null
    max_users?: number | null
    has_spots?: boolean | number | null
    enable_registration_time?: number | null
    status?: string | null
    past?: boolean | number | null
    user_booked?: boolean | number | null
    user_in_standby?: boolean | number | null
    stand_by_position?: number | null
    schedule_user_id?: number | null
    registered?: number | null
    free?: number | null
    booked_users?: ArboxScheduleUser[] | null
    schedule_stand_by?: unknown[] | null
    coach?: {
        id?: number
        full_name?: string
        first_name?: string
        last_name?: string
    } | null
    second_coach?: {
        id?: number
        full_name?: string
        first_name?: string
        last_name?: string
    } | null
    box_categories?: {
        name?: string | null
        [k: string]: unknown
    } | null
    locations_box?: {
        id: number
        location?: string
    } | null
    series?: {
        membership_types?: Array<{
            id?: number
            name?: string
            show_in_app?: number | boolean | null
            [k: string]: unknown
        }> | null
        [k: string]: unknown
    } | null
}

export type ArboxBetweenDatesResponse = {
    data: ArboxLesson[]
}

export type ArboxWeeklyResponse = string[]

export type ArboxBoxMessage = {
    id: number
    message?: string | null
    subject?: string | null
    created_at?: string
    action?: string
    box?: {
        id?: number
        name?: string
        cloudinary_image?: string
    } | null
    [k: string]: unknown
}

export type ArboxScheduleInvitation = {
    id: number
    users_id: number
    friend_connection_id: number
    schedule_id: number
    action: string
    created_at: string
    schedule?: ArboxLesson | null
    friend_connection?: {
        user?: {
            id: number
            full_name?: string
            full_name_shorten?: string
            image?: string | null
        } | null
        friend_user?: {
            id: number
            full_name?: string
            full_name_shorten?: string
            image?: string | null
        } | null
    } | null
}

// The current (HAR 2026-11/12) feed format groups cards into sections of
// `{settings, items[]}`. The legacy flat keys (boxMessage, scheduleInvitation,
// …) are kept for older/mock responses.
export type ArboxFeedSection<T = Record<string, unknown>> = {
    settings?: { dots?: boolean; cardType?: string } | null
    items?: T[] | null
    [k: string]: unknown
}

// One feed card representing an incoming friend request: a `notifications`
// section item with action === 'friendRequest' (HAR 2026-11-29 / 2026-12-13).
// The embedded relation's `status` is 0 while pending, 1 once approved.
export type ArboxFeedFriendRequest = {
    id: number
    users_id?: number
    friend_connection_id?: number
    schedule_id?: number | null
    action?: string
    cardAction?: string
    swipeable?: boolean
    created_at?: string
    friend_connection?: {
        id?: number
        users_id?: number
        friend_users_id?: number
        status?: number
        user?: {
            id: number
            first_name?: string
            last_name?: string
            full_name?: string
            full_name_shorten?: string
            last_name_shorten?: string
            image?: string | null
            is_user?: boolean
        } | null
    } | null
}

export type ArboxFeedResponse = {
    boxMessage?: ArboxBoxMessage[]
    topPriority?: {
        items?: Array<{
            schedule_id?: number
            [k: string]: unknown
        }>
        [k: string]: unknown
    } | null
    friendRequestAccepted?: unknown[]
    scheduleUserStatus?: unknown | null
    scheduleInvitation?: ArboxScheduleInvitation[]
    standbyEntranceApproval?: unknown[]
    hokRefusal?: unknown[]
    notifications?: ArboxFeedSection | null
    bookings?: ArboxFeedSection | null
    logbook?: ArboxFeedSection | null
    memberships?: {
        settings?: { dots?: boolean; cardType?: string; [k: string]: unknown }
        items?: ArboxMembershipUsage[]
        [k: string]: unknown
    } | null
    [k: string]: unknown
}

export type ArboxApiError = {
    status: number
    url: string
    bodyText?: string
}
