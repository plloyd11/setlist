/**
 * A band calendar as an iCalendar file (RFC 5545), for Google, Apple and Outlook to
 * subscribe to. Times are written *floating* (no zone): the calendar stores wall-clock
 * time where the band is, and a floating time shows at that hour wherever the reader's
 * calendar is set, which is what a band in one town wants.
 */
import { addDays } from '#lib/utils/practiceLog.js';

export interface IcsEntry {
	/** Unique and stable across fetches, so an edit replaces rather than duplicates */
	uid: string;
	summary: string;
	/** YYYY-MM-DD */
	date: string;
	/** "HH:MM". Null makes it an all-day entry. */
	startTime: string | null;
	/** "HH:MM"; at or before the start means it runs past midnight */
	endTime: string | null;
	location: string | null;
	description: string | null;
	/** When it last changed, as an ISO instant */
	updatedAt: string;
}

/** How long a timed entry with no end runs */
const DEFAULT_MINUTES = 120;
const DAY_MINUTES = 24 * 60;

/** Backslash, semicolon, comma and line breaks are special in a TEXT value */
export const escapeText = (value: string): string =>
	value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\r|\n/g, '\\n');

const encoder = new TextEncoder();

/** Lines are at most 75 octets; a longer one continues on lines that start with a space */
export function foldLine(line: string): string {
	if (encoder.encode(line).length <= 75) return line;
	const parts: string[] = [];
	let current = '';
	let size = 0;
	// Whole characters only, so a multi-byte character is never split
	for (const char of line) {
		const bytes = encoder.encode(char).length;
		const limit = parts.length === 0 ? 75 : 74;
		if (size + bytes > limit) {
			parts.push(current);
			current = '';
			size = 0;
		}
		current += char;
		size += bytes;
	}
	parts.push(current);
	return parts.join('\r\n ');
}

const compactDate = (date: string) => date.replaceAll('-', '');

/** 2026-12-07T19:42:53.928Z → 20261207T194253Z */
const utcStamp = (iso: string) =>
	new Date(iso)
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');

const toMinutes = (time: string) => {
	const [h, m] = time.split(':').map(Number);
	return h * 60 + m;
};

const clock = (minutes: number) =>
	`${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}00`;

function when(entry: IcsEntry): string[] {
	if (!entry.startTime) {
		return [
			`DTSTART;VALUE=DATE:${compactDate(entry.date)}`,
			`DTEND;VALUE=DATE:${compactDate(addDays(entry.date, 1))}`
		];
	}
	const start = toMinutes(entry.startTime);
	let end = entry.endTime ? toMinutes(entry.endTime) : start + DEFAULT_MINUTES;
	let endDate = entry.date;
	if (entry.endTime ? end <= start : end >= DAY_MINUTES) {
		endDate = addDays(entry.date, 1);
		end = end % DAY_MINUTES;
	}
	return [
		`DTSTART:${compactDate(entry.date)}T${clock(start)}`,
		`DTEND:${compactDate(endDate)}T${clock(end)}`
	];
}

export function buildCalendar(name: string, entries: IcsEntry[]): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Setlist//Band calendar//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escapeText(name)}`,
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
		'X-PUBLISHED-TTL:PT1H'
	];
	for (const entry of entries) {
		const stamp = utcStamp(entry.updatedAt);
		lines.push(
			'BEGIN:VEVENT',
			`UID:${entry.uid}`,
			`DTSTAMP:${stamp}`,
			`LAST-MODIFIED:${stamp}`,
			...when(entry),
			`SUMMARY:${escapeText(entry.summary)}`
		);
		if (entry.location) lines.push(`LOCATION:${escapeText(entry.location)}`);
		if (entry.description) lines.push(`DESCRIPTION:${escapeText(entry.description)}`);
		lines.push('END:VEVENT');
	}
	lines.push('END:VCALENDAR');
	return lines.map(foldLine).join('\r\n') + '\r\n';
}
