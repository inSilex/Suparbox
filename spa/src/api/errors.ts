// Shared error-message extraction for Arbox API failures. `ArboxApiError`
// carries the raw response body; Arbox sometimes nests a user-facing message
// inside it (error.messageToUser / message / error.message).
export function parseArboxApiError(e: unknown, fallback: string): string {
    const err = e as Partial<{ message: string; status: number; bodyText: string }>
    if (err?.status === 401 || err?.status === 403) return 'Authentication expired. Please log in again.'
    if (err?.status === 429) return 'Too many requests. Please wait a moment and try again.'
    if (err?.bodyText && err.status !== undefined) {
        try {
            const body = JSON.parse(err.bodyText)
            const msg = body?.error?.messageToUser || body?.message || body?.error?.message
            if (msg) return Array.isArray(msg) ? (msg[0]?.message || msg[0]) : String(msg)
        } catch { /* not JSON — fall through */ }
    }
    return err?.message || fallback
}