import {buildPushHTTPRequest} from "@pushforge/builder";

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

export default {
	async fetch(request, env) {
		if (request.method === "OPTIONS") {
			return new Response(null, { headers: CORS_HEADERS })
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

		const parsedSubscription = JSON.parse(subscription_json)
		const parsedBooking = JSON.parse(booking_json)

		const alarmDate = new Date(alarm_time)
		if (isNaN(alarmDate.getTime())) return addCors(Response.json({ error: "Invalid alarm_time" }, { status: 400 }))

		const now = new Date()
		//if (alarmDate <= now) return addCors(Response.json({ error: "alarm_time must be in the future" }, { status: 400 }))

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

	async scheduled(controller, env, ctx) {
		const now = new Date().toISOString()

		const result = await env.suparbox_alarms.prepare(
			"SELECT * FROM pending_alarms WHERE alarm_time <= ? ORDER BY alarm_time ASC"
		).bind(now).all()

		if (result?.results) {
			for (const row of result.results as Array<{ id: number; alarm_time: string, subscription_json: string }>) {
				const id = row.id
				const alarmTime = row.alarm_time
				const subscription = JSON.parse(row.subscription_json)
				const privateJWK = {"alg":"ES256","key_ops":["sign"],"ext":true,"kty":"EC","x":"QLuuLgdlz9_tXZDHKEWDrvNOZoiNvxm2PVJKjk7_nqA","y":"VD9io1DYviVvnMUb_yPgri-LDPaLXG3W0EtxLcv3KcI","crv":"P-256","d":"pj3pxW30hDf-gU2907Gv7oG7kt4s3h7tLKh-IFS9Jwk"}

				console.log(`Alarm triggered: ${alarmTime} (id=${id})`)

				const { endpoint, headers, body } = await buildPushHTTPRequest({
					privateJWK,
					subscription,
					message: {
						payload: {
							title: "New Message",
							body: "You have a new notification!",
							icon: "/icon.png"
						},
						adminContact: "mailto:admin@example.com",
						options: {
							ttl: 23 * 60 * 60
						}
					}
				});

				const response = await fetch(endpoint, {
					method: "POST",
					headers,
					body
				});

				if (response.status === 201) {
					console.log("Notification sent");
				}
				else {
					console.log(response)
					console.log(await response.json())
				}


				await env.suparbox_alarms.prepare(
					"DELETE FROM pending_alarms WHERE id = ?"
				).bind(id).run()
			}
		}
	},
};
