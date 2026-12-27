// Monthly lesson quota for the profile bubble.
//
// The data comes from the feed's `memberships` section (HAR 2026-11-29 /
// 2026-12-13): `frequencyDetails` carries the current month's window and
// the plan's allowance, `totalSessions` the monthly total, `leftUnit` the
// remainder, and `displayedEndDate` the window end. The memberships
// endpoint does NOT carry these fields — only the feed does.
//
// The wording is fetched from the server's translation strings
// (/api/v2/translations/<lang>), exactly like the official app does;
// when the copy is unavailable we fall back to our own strings.

export type MembershipUsageCopy = {
    bookingsLeft?: string | null
    bookingsLeftOnly?: string | null
} | null | undefined

export type MembershipUsageItem = {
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

export type UsageLines = { primary: string | null; secondary: string | null }

function interpolate(template: string, vars: Record<string, string>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '')
}

// The lines read as sentence starts in the bubble, so they get a capital
// first letter regardless of the source's casing (the server strings are
// lowercase).
function capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1)
}

// Date-only ISO string -> "Dec 31, 2026". Parsed component-wise so the
// result never shifts by a timezone offset.
function formatDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number)
    if (!y || !m || !d) return iso
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function usageLines(item: MembershipUsageItem | null | undefined, copy: MembershipUsageCopy): UsageLines {
    const primary =
        item && item.leftUnit != null && item.totalSessions != null
            ? copy?.bookingsLeft
                ? interpolate(copy.bookingsLeft, { leftUnit: String(item.leftUnit), totalSessions: String(item.totalSessions) })
                : `${item.leftUnit} of ${item.totalSessions} lessons left this month`
            : null
    const endDate = item?.displayedEndDate ?? item?.frequencyDetails?.end ?? null
    const secondary = endDate
        ? copy?.bookingsLeftOnly
            ? interpolate(copy.bookingsLeftOnly, { endDate: formatDate(endDate) })
            : `valid until ${formatDate(endDate)}`
        : null
    return { primary: primary ? capitalize(primary) : null, secondary: secondary ? capitalize(secondary) : null }
}