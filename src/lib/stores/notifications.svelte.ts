import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * How many notifications are waiting, by band. The nav and the band area all read this
 * one count, so a badge can't say one thing in the rail and another on a band's tab.
 * It's read by the browser through RLS, on each navigation and when the tab comes back
 * into view: there's no realtime channel, since a count a few minutes old is fine.
 */
export const notifications = $state<{ byBand: Record<string, number>; total: number }>({
	byBand: {},
	total: 0
});

/** More unread than anyone needs counted: past this the badge says "99+" anyway */
const MAX_COUNTED = 500;

let client: SupabaseClient | null = null;
let userId: string | null = null;

/** Whose notifications these are. Null signs out, and clears the count. */
export function connectNotifications(supabase: SupabaseClient | null, id: string | null) {
	if (id === userId && supabase === client) return;
	client = supabase;
	userId = id;
	notifications.byBand = {};
	notifications.total = 0;
	void refreshNotifications();
}

export async function refreshNotifications() {
	if (!client || !userId) return;
	const { data, error } = await client
		.from('notifications')
		.select('band_id')
		.eq('user_id', userId)
		.is('read_at', null)
		.limit(MAX_COUNTED);
	// Offline, or a deploy ahead of its migration: keep what was showing
	if (error || !data) return;

	const byBand: Record<string, number> = {};
	for (const row of data) byBand[row.band_id] = (byBand[row.band_id] ?? 0) + 1;
	notifications.byBand = byBand;
	notifications.total = data.length;
}

/** Opening a demo is reading what was said on it */
export async function markDemoRead(trackId: string) {
	if (!client || !userId) return;
	const { error } = await client
		.from('notifications')
		.update({ read_at: new Date().toISOString() })
		.eq('user_id', userId)
		.eq('track_id', trackId)
		.is('read_at', null);
	if (!error) await refreshNotifications();
}

/** The calendar's kinds. A called-off event's rows have no event left to point at. */
const CALENDAR_KINDS = ['event_added', 'event_moved', 'event_cancelled'];

/** Opening a band's calendar is seeing what's been booked, moved and called off */
export async function markCalendarRead(bandId: string) {
	if (!client || !userId) return;
	const { error } = await client
		.from('notifications')
		.update({ read_at: new Date().toISOString() })
		.eq('user_id', userId)
		.eq('band_id', bandId)
		.in('kind', CALENDAR_KINDS)
		.is('read_at', null);
	if (!error) await refreshNotifications();
}

/** A badge's text: the count, capped where it stops meaning anything */
export function badgeText(count: number): string {
	return count > 99 ? '99+' : String(count);
}
