import {buildPushHTTPRequest} from "@pushforge/builder";
import type { PushSubscription } from "@pushforge/builder";
import type { AlarmRequest } from "@shared/alarm";
import type { GymbystWeekResponse, GymbystWorkout } from "@shared/gymbyst";

const ALARM_INTERVAL_MINUTES = 15;

const CORS_HEADERS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type",
}

function addCors(response: Response): Response {
	for (const [key, value] of Object.entries(CORS_HEADERS)) {
		response.headers.set(key, value)
	}
	return response
}

const MAX_ALARM_HOURS = 14 * 24 // 14 days in hours

const PUSH_TTL = 23 * 60 * 60 // seconds; pushforge caps at 24h

type AlarmRow = { id: number; alarm_time: string; subscription_json: string }

/**
 * Mirror of @pushforge/builder's internal validatePrivateJWK, run ONCE per
 * tick outside the row loop. A misconfigured VAPID key fails *every* row, and
 * per-row classification would then delete every pending alarm as "permanent"
 * poison — so a bad key must fail the whole tick loudly instead, deleting
 * nothing.
 */
function validatePrivateJWKConfig(raw: string): void {
	let jwk: Record<string, unknown>
	try {
		jwk = JSON.parse(raw) as Record<string, unknown>
	} catch {
		throw new Error('PUSH_PRIVATE_JWK is not valid JSON — fix the worker secret/vars')
	}
	if (jwk?.kty !== 'EC') throw new Error("PUSH_PRIVATE_JWK is misconfigured: 'kty' must be 'EC'")
	if (jwk?.crv !== 'P-256') throw new Error("PUSH_PRIVATE_JWK is misconfigured: 'crv' must be 'P-256'")
	for (const coord of ['x', 'y', 'd']) {
		if (typeof jwk[coord] !== 'string' || !jwk[coord]) {
			throw new Error(`PUSH_PRIVATE_JWK is misconfigured: missing or invalid '${coord}'`)
		}
	}
}

async function deleteAlarmRow(env: Env, id: number): Promise<void> {
	await env.suparbox_alarms.prepare("DELETE FROM pending_alarms WHERE id = ?").bind(id).run()
}

/** Error bodies are not guaranteed to be JSON (empty, or HTML from a proxy);
 *  response.json() on those throws — which is exactly what used to poison the
 *  cron queue. Read as text and truncate instead. */
async function safeResponseDetail(response: Response): Promise<string> {
	try {
		const text = (await response.text()).slice(0, 300)
		return text ? ` — ${text}` : ''
	} catch {
		return ''
	}
}

/**
 * Delivers one alarm row. Failures are classified so a single bad subscription
 * can neither abort the tick nor block the rows behind it:
 *  - permanent (unparseable data, invalid endpoint/keys, 404/410 dead
 *    subscription) → row deleted; it could never succeed
 *  - transient (network rejection, 429/5xx) → row kept for the next tick
 */
async function processAlarmRow(row: AlarmRow, env: Env): Promise<void> {
	const id = row.id
	console.log(`Alarm triggered: ${row.alarm_time} (id=${id})`)

	let subscription: PushSubscription
	try {
		subscription = JSON.parse(row.subscription_json)
	} catch {
		console.error(`Alarm id=${id}: subscription_json is not valid JSON — deleting row (it could never be delivered).`)
		await deleteAlarmRow(env, id)
		return
	}

	let endpoint: string
	let headers: Record<string, string> | Headers
	let body: ArrayBuffer
	try {
		const built = await buildPushHTTPRequest({
			privateJWK: env.PUSH_PRIVATE_JWK,
			subscription,
			message: {
				// Intentionally empty: the push is a wake-up signal — the SW reads
				// the booking data from its own IDB state.
				payload: {},
				adminContact: `mailto:${env.PUSH_CONTACT_EMAIL}`,
				options: { ttl: PUSH_TTL },
			},
		})
		endpoint = built.endpoint
		headers = built.headers
		body = built.body
	} catch (err) {
		// Deterministic failure (invalid endpoint, malformed keys, bad JWK shape
		// that slipped past the tick-level check) — retrying can never help.
		console.error(`Alarm id=${id}: cannot build push request (${err instanceof Error ? err.message : String(err)}) — deleting row.`)
		await deleteAlarmRow(env, id)
		return
	}

	let response: Response
	try {
		response = await fetch(endpoint, { method: 'POST', headers, body })
	} catch (err) {
		// Network-level failure (DNS, connection, TLS, push-service outage):
		// transient — keep the row; the next tick retries it.
		console.error(`Alarm id=${id}: push delivery failed (${err instanceof Error ? err.message : String(err)}) — keeping row for retry.`)
		return
	}

	if (response.status === 201) {
		console.log(`Alarm id=${id}: notification sent`)
		await deleteAlarmRow(env, id)
		return
	}

	if (response.status === 404 || response.status === 410) {
		// Standard web-push semantics: the push service no longer knows this
		// subscription (expired or rotated) — deleting the row is the cleanup.
		console.error(`Alarm id=${id}: push service returned ${response.status} — subscription is dead; deleted row.`)
		await deleteAlarmRow(env, id)
		return
	}

	// Any other non-201 (429, 5xx, …): treat as transient — keep for retry.
	const detail = await safeResponseDetail(response)
	console.error(`Alarm id=${id}: push service returned ${response.status} ${response.statusText}${detail} — keeping row for retry.`)
}

// ---------------------------------------------------------------------------
// Gymbyst workouts (read-only mirror of the gym's published programming,
// synced into D1 by the gymbyst extraction service). Only groups explicitly
// marked public for Suparbox are exposed; nothing member-related exists here.
// ---------------------------------------------------------------------------

/** Raw D1 row: membership_types is still the stored JSON string here; it is
 *  parsed into the shared GymbystWorkout shape on the way out. */
type GymbystWorkoutRow = {
	workout_date: string
	group_name: string
	group_color: string
	group_description: string
	membership_types: string
	name: string
	description: string
}

/** Sunday..Saturday week containing `isoDate` (the app's grid starts weeks on Sunday). */
function isoWeekContaining(isoDate: string): { week_start: string; week_end: string } {
	const d = new Date(`${isoDate}T00:00:00Z`)
	const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - d.getUTCDay()))
	const end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000)
	return { week_start: start.toISOString().slice(0, 10), week_end: end.toISOString().slice(0, 10) }
}

async function handleGymbystWorkouts(url: URL, env: Env): Promise<Response> {
	const date = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10)
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(`${date}T00:00:00Z`).getTime())) {
		return Response.json({ error: "date must be a valid ISO date (YYYY-MM-DD)" }, { status: 400 })
	}

	const { week_start, week_end } = isoWeekContaining(date)

	try {
		const result = await env.gymbyst_db.prepare(
			`SELECT w.workout_date, g.name AS group_name, g.color AS group_color,
			        g.description AS group_description, g.membership_types,
			        w.name, w.description
			 FROM gymbyst_workouts w
			 JOIN gymbyst_groups g ON g.id = w.group_id AND g.network_id = w.network_id
			 WHERE w.workout_date BETWEEN ? AND ?
			   AND w.status = 'published'
			   AND g.is_public_in_suparbox = 1
			   AND g.is_internal = 0
			 ORDER BY w.workout_date, g.sort_order, w.order_in_day`
		).bind(week_start, week_end).all<GymbystWorkoutRow>()

		// membership_types is stored as a JSON string; hand clients a parsed array
		// so they can filter groups by membership type without touching D1.
		const workouts: GymbystWorkout[] = (result.results ?? []).map((row) => {
			let membershipTypes: Array<{ id: string; name: string }> = []
			try {
				const parsed = JSON.parse(row.membership_types || "[]")
				if (Array.isArray(parsed)) membershipTypes = parsed
			} catch {
				// malformed JSON in the mirror — expose no membership types rather than fail the week
			}
			return {
				workout_date: row.workout_date,
				group_name: row.group_name,
				group_color: row.group_color,
				group_description: row.group_description,
				membership_types: membershipTypes,
				name: row.name,
				description: row.description,
			}
		})

		return Response.json({ week_start, week_end, workouts } satisfies GymbystWeekResponse)
	} catch (err) {
		// Include the binding names present at runtime: a missing/misnamed D1
		// binding otherwise surfaces as an opaque "reading 'prepare'" TypeError.
		return Response.json(
			{ error: "Failed to fetch gymbyst workouts", details: String(err), bindings: Object.keys(env).sort().join(",") },
			{ status: 500 },
		)
	}
}

export default {
	async fetch(request: Request, env: Env) {
		if (request.method === "OPTIONS") {
			return new Response(null, { headers: CORS_HEADERS })
		}

		const url = new URL(request.url)
		if (url.pathname === "/gymbyst/workouts") {
			if (request.method !== "GET") {
				return addCors(Response.json({ error: "Method not allowed" }, { status: 405 }))
			}
			return addCors(await handleGymbystWorkouts(url, env))
		}

		if (request.method === "GET") {
			try {
				const result = await env.suparbox_alarms.prepare(
					"SELECT * FROM pending_alarms ORDER BY alarm_time ASC"
				).all()

				const alarms: Array<{ id: number; uuid: string; alarm_time: string; subscription_json: string; booking_json: string }> = []
				for (const row of result?.results ?? []) {
					alarms.push({
						id: row.id as number,
						uuid: row.uuid as string,
						alarm_time: row.alarm_time as string,
						subscription_json: row.subscription_json as string,
						booking_json: row.booking_json as string,
					})
				}

				return addCors(Response.json(alarms))
			} catch (err) {
				return addCors(Response.json({ error: "Failed to fetch alarms", details: String(err) }, { status: 500 }))
			}
		}

		if (request.method === "DELETE") {
			const url = new URL(request.url)
			const uuid = url.searchParams.get("uuid")

			if (!uuid || typeof uuid !== "string") {
				return addCors(Response.json({ error: "Missing uuid parameter" }, { status: 400 }))
			}

			try {
				await env.suparbox_alarms.prepare(
					"DELETE FROM pending_alarms WHERE uuid = ?"
				).bind(uuid).run()

				return addCors(Response.json({ success: true, deleted_uuid: uuid }))
			} catch (err) {
				return addCors(Response.json({ error: "Database deletion failed", details: String(err) }, { status: 500 }))
			}
		}

		if (request.method !== "POST") {
			return addCors(Response.json({ error: "Method not allowed" }, { status: 405 }))
		}

		let body
		try {
			body = await request.json()
		} catch {
			return addCors(Response.json({ error: "Invalid JSON in request body" }, { status: 400 }))
		}

		const { alarm_time, subscription_json, booking_json } = body as Record<string, unknown>

		if (typeof alarm_time !== "string") return addCors(Response.json({ error: "alarm_time must be a string" }, { status: 400 }))
		if (typeof subscription_json !== "string") return addCors(Response.json({ error: "subscription_json must be a string" }, { status: 400 }))
		if (typeof booking_json !== "string") return addCors(Response.json({ error: "booking_json must be a string" }, { status: 400 }))

		const alarmReq: AlarmRequest = { alarm_time, subscription_json, booking_json }

		const alarmDate = new Date(alarm_time)
		if (isNaN(alarmDate.getTime())) return addCors(Response.json({ error: "Invalid alarm_time" }, { status: 400 }))

		const now = new Date()
		if (alarmDate <= now) return addCors(Response.json({ error: "alarm_time must be in the future" }, { status: 400 }))

		const maxMs = MAX_ALARM_HOURS * 60 * 60 * 1000
		if (alarmDate.getTime() - now.getTime() > maxMs) return addCors(Response.json({ error: "alarm_time cannot be more than 14 days in the future" }, { status: 400 }))

		const msPerMinute = 60 * 1000
		const msPerInterval = ALARM_INTERVAL_MINUTES * msPerMinute

		const roundedAlarmTimeMs = Math.ceil((alarmDate.getTime() - now.getTime()) / msPerInterval) * msPerInterval + now.getTime()
		const roundedAlarmTime = new Date(roundedAlarmTimeMs)
		const isoAlarmTime = roundedAlarmTime.toISOString()

		let uuid: string
		try {
			await env.suparbox_alarms.prepare(
				"CREATE TABLE IF NOT EXISTS pending_alarms (id INTEGER PRIMARY KEY AUTOINCREMENT, uuid TEXT NOT NULL UNIQUE, alarm_time DATETIME NOT NULL, subscription_json TEXT NOT NULL, booking_json TEXT NOT NULL)"
			).run()

			uuid = crypto.randomUUID()
			await env.suparbox_alarms.prepare(
				"INSERT INTO pending_alarms (uuid, alarm_time, subscription_json, booking_json) VALUES (?, ?, ?, ?)"
			).bind(uuid, isoAlarmTime, subscription_json, booking_json).run()

			await env.suparbox_alarms.prepare("CREATE INDEX IF NOT EXISTS idx_uuid ON pending_alarms(uuid)").run()
		} catch (err) {
			return addCors(Response.json({ error: "Database insertion failed", details: String(err) }, { status: 500 }))
		}

		return addCors(Response.json({ success: true, alarm_time: isoAlarmTime, uuid }))
	},

	async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
		// Fail the whole tick on a misconfigured VAPID key — before any row is
		// touched (see validatePrivateJWKConfig).
		validatePrivateJWKConfig(env.PUSH_PRIVATE_JWK)

		const now = new Date().toISOString()

		const result = await env.suparbox_alarms.prepare(
			"SELECT * FROM pending_alarms WHERE alarm_time <= ? ORDER BY alarm_time ASC"
		).bind(now).all()

		for (const row of (result?.results ?? []) as AlarmRow[]) {
			// Per-row isolation: one bad subscription must never abort the tick
			// or block the rows behind it (head-of-line blocking). processAlarmRow
			// classifies every expected failure; only surprises (e.g. D1 errors)
			// land in this catch.
			try {
				await processAlarmRow(row, env)
			} catch (err) {
				console.error(`Alarm id=${row.id}: unexpected error: ${err instanceof Error ? err.message : String(err)}`)
			}
		}
	},
};
