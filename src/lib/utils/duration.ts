/**
 * Parse a "mm:ss" duration string to total seconds.
 * Returns null for invalid input.
 * Valid range: "0:01" to "999:59" (duration_seconds must be > 0)
 */
export function parseDuration(input: string): number | null {
	const match = input.trim().match(/^(\d{1,3}):([0-5]\d)$/);
	if (!match) return null;
	const minutes = parseInt(match[1], 10);
	const seconds = parseInt(match[2], 10);
	const total = minutes * 60 + seconds;
	return total > 0 ? total : null;
}

/**
 * Lenient duration parser for set-length style inputs.
 * Accepts "45" (bare minutes), "45:00" (mm:ss), "1:30:00" (h:mm:ss),
 * "1h", "1h30", and "90m". Returns total seconds, or null for invalid input.
 */
export function parseDurationLenient(input: string): number | null {
	const t = input.trim().toLowerCase();
	if (!t) return null;

	const hms = t.match(/^(\d{1,2}):([0-5]?\d):([0-5]\d)$/);
	if (hms) {
		const total = parseInt(hms[1], 10) * 3600 + parseInt(hms[2], 10) * 60 + parseInt(hms[3], 10);
		return total > 0 ? total : null;
	}

	const strict = parseDuration(t);
	if (strict !== null) return strict;

	// "1h", "1h30", "1h30m", "90m", "90 min"
	const hm = t.match(/^(?:(\d{1,2})\s*h)?\s*(?:(\d{1,3})\s*(?:m|min|mins)?)?$/);
	if (hm && (hm[1] || hm[2])) {
		const total = (parseInt(hm[1] ?? '0', 10) || 0) * 3600 + (parseInt(hm[2] ?? '0', 10) || 0) * 60;
		return total > 0 ? total : null;
	}

	return null;
}

/**
 * Format a long stretch of time, like a whole library: "57m", "1h 3m".
 */
export function formatRunTime(totalSeconds: number): string {
	const minutes = Math.round(totalSeconds / 60);
	const h = Math.floor(minutes / 60);
	return h > 0 ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

/**
 * Format total seconds to a "m:ss" display string.
 * Example: 225 -> "3:45"
 *
 * Songs are whole seconds, but a demo's length is read off its audio and has a
 * fraction: to the nearest second, as the player's Length reads it.
 */
export function formatDuration(totalSeconds: number): string {
	const whole = Math.round(totalSeconds);
	const minutes = Math.floor(whole / 60);
	const seconds = whole % 60;
	return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
