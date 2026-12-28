/**
 * The public Gymbest contract: exactly what GET /gymbest/workouts exposes.
 *
 * Shared between the alarm worker (which serves the endpoint, reading the
 * D1 mirror synced by the gymbest extraction service) and the SPA (which
 * consumes it). Types only — `import type` everywhere, so no build ever
 * needs to resolve this module at runtime (same pattern as shared/alarm.ts).
 *
 * Deliberately NOT here: D1 column names, group visibility flags, and the
 * extractor's internals — those stay behind the worker.
 */

/** A gym membership/branch a Gymbest group can be tied to.
 *  `id` is the gym's own opaque identifier (Firebase-style string). */
export interface GymbestMembershipType {
	id: string
	name: string
}

/** One published workout slot, as publicly exposed by the worker. */
export interface GymbestWorkout {
	/** ISO date, YYYY-MM-DD */
	workout_date: string
	group_name: string
	/** Hex color, as the gym assigned the group */
	group_color: string
	group_description: string
	/** Parsed from the group's JSON column; clients filter groups by this */
	membership_types: GymbestMembershipType[]
	/** Workout title; possibly empty (drafts/coach habit) */
	name: string
	/** The workout payload, multi-line, exactly as the coach wrote it */
	description: string
}

/** Response of GET /gymbest/workouts?date=YYYY-MM-DD (date optional). */
export interface GymbestWeekResponse {
	/** Sunday of the returned week, ISO date */
	week_start: string
	/** Saturday of the returned week, ISO date */
	week_end: string
	/** Ordered: by day, then group sort_order, then slot order within the day */
	workouts: GymbestWorkout[]
}
