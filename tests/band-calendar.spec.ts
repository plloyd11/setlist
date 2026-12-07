/**
 * The band calendar: gigs and practices, the days members can't make, and a gig's setlist
 * keeping in step with it.
 *
 * REQUIRES migration 20261207120000_create_band_calendar.sql.
 */
import type { Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures';
import { createTestUser, deleteTestUser } from './helpers/auth';
import { safeDelete } from './helpers/cleanup';
import { createBand, createBandEvent } from './helpers/factories';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

const DAY_MS = 86_400_000;

/** A day from now on this machine, as the calendar writes it. The browser shares its zone. */
function dayAhead(days: number): string {
	const when = new Date(Date.now() + days * DAY_MS);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
}

/** The first Friday at least `minDays` out */
function fridayAhead(minDays: number): string {
	for (let i = minDays; i < minDays + 7; i++) {
		const when = new Date(Date.now() + i * DAY_MS);
		if (when.getDay() === 5) return dayAhead(i);
	}
	throw new Error('unreachable');
}

function addDays(date: string, days: number): string {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

async function join(bandId: string, userId: string) {
	await adminClient
		.from('band_members')
		.insert({ band_id: bandId, user_id: userId, role: 'member' });
}

async function nameUser(userId: string, displayName: string) {
	const { error } = await adminClient
		.from('profiles')
		.upsert({ id: userId, display_name: displayName });
	if (error) throw new Error(`Could not name the test user: ${error.message}`);
}

/** Opens the calendar on a day, so its panel is the one on screen */
async function openDay(page: Page, bandId: string, date: string) {
	await page.goto(`/bands/${bandId}/calendar?on=${date}`);
	await expect(page.getByTestId('day-panel')).toBeVisible();
}

test.describe('Band calendar', () => {
	test('a member adds a practice, moves it and takes it off', async ({ page, testUser }) => {
		const band = await createBand(page, testUser.id);
		const date = dayAhead(3);
		try {
			await page.goto(`/bands/${band.id}/calendar`);
			await page.getByRole('button', { name: 'Add gig or practice' }).click();
			const dialog = page.getByRole('dialog');
			await expect(dialog.getByRole('button', { name: 'Practice', exact: true })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await dialog.getByLabel('Date', { exact: true }).fill(date);
			await dialog.getByLabel('Starts').fill('19:30');
			await dialog.getByLabel(/^Where/).fill('Room 4');
			await dialog.getByRole('button', { name: 'Add', exact: true }).click();
			await expect(dialog).toBeHidden();

			// It's on the day, and the grid's cell says so
			const panel = page.getByTestId('day-panel');
			await expect(panel).toContainText('Practice');
			await expect(panel).toContainText(/7:30\s*PM · Room 4/);
			await expect(page.locator(`button[data-date="${date}"]`)).toHaveAttribute(
				'aria-label',
				/Practice, 7:30\s*PM/
			);

			const { data: rows } = await adminClient
				.from('band_events')
				.select('id, kind, starts_on, start_time, location, created_by')
				.eq('band_id', band.id);
			expect(rows).toMatchObject([
				{
					kind: 'practice',
					starts_on: date,
					start_time: '19:30:00',
					location: 'Room 4',
					created_by: testUser.id
				}
			]);

			// Moved to eight
			await panel.getByRole('button', { name: 'Edit Practice' }).click();
			await dialog.getByLabel('Starts').fill('20:00');
			await dialog.getByRole('button', { name: 'Save', exact: true }).click();
			await expect(panel).toContainText(/8:00\s*PM · Room 4/);

			// And off
			await panel.getByRole('button', { name: 'Remove Practice' }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
			await expect(panel).toContainText('Nothing booked.');
			const { count } = await adminClient
				.from('band_events')
				.select('id', { count: 'exact', head: true })
				.eq('band_id', band.id);
			expect(count).toBe(0);
		} finally {
			await safeDelete('bands', band.id);
		}
	});

	test("days off show the band who's out, and open dates go round them", async ({
		page,
		browser,
		testUser
	}) => {
		const stamp = Date.now();
		const band = await createBand(page, testUser.id);
		const userB = await createSecondUser(browser);
		const friday = fridayAhead(7);
		const saturday = addDays(friday, 1);
		const sunday = addDays(friday, 2);
		try {
			await join(band.id, userB.user.id);
			await nameUser(userB.user.id, `Numba ${stamp}`);

			// B is away Friday to Sunday
			await userB.page.goto(`/bands/${band.id}/calendar`);
			await userB.page.getByRole('button', { name: 'Mark days off' }).click();
			const dialog = userB.page.getByRole('dialog');
			await dialog.getByLabel('From').fill(friday);
			await dialog.getByLabel('To').fill(sunday);
			await dialog.getByLabel(/^Why/).fill('holiday');
			await dialog.getByRole('button', { name: 'Mark as out' }).click();
			await expect(dialog).toBeHidden();
			await expect(userB.page.getByTestId('your-days-off')).toContainText('holiday');

			const { data: out } = await adminClient
				.from('band_unavailable_days')
				.select('day, note')
				.eq('band_id', band.id)
				.eq('user_id', userB.user.id)
				.order('day');
			expect(out).toEqual([
				{ day: friday, note: 'holiday' },
				{ day: saturday, note: 'holiday' },
				{ day: sunday, note: 'holiday' }
			]);

			// A gig already booked on the Saturday now has someone who can't make it
			await createBandEvent(band.id, testUser.id, {
				kind: 'gig',
				starts_on: saturday,
				location: 'The Crown'
			});
			await openDay(page, band.id, saturday);
			const panel = page.getByTestId('day-panel');
			await expect(panel).toContainText('Gig at The Crown');
			await expect(panel).toContainText(`Numba ${stamp} can't make it`);
			await expect(panel.getByRole('list', { name: 'Out this day' })).toContainText('holiday');
			await expect(page.locator(`button[data-date="${friday}"]`)).toHaveAttribute(
				'aria-label',
				new RegExp(`Numba ${stamp} out`)
			);

			// Neither the Friday nor the Saturday is open; the next Friday is
			const open = page.getByTestId('open-dates');
			await expect(open.locator(`[data-date="${addDays(friday, 7)}"]`)).toBeVisible();
			await expect(open.locator(`[data-date="${friday}"]`)).toHaveCount(0);
			await expect(open.locator(`[data-date="${saturday}"]`)).toHaveCount(0);

			// B is back after all
			await userB.page
				.getByTestId('your-days-off')
				.getByRole('button', { name: /^Free up/ })
				.click();
			await expect(userB.page.getByTestId('your-days-off')).toHaveCount(0);
			await openDay(page, band.id, friday);
			await expect(page.getByTestId('open-dates').locator(`[data-date="${friday}"]`)).toBeVisible();
		} finally {
			await userB.cleanup();
			await adminClient.from('profiles').delete().eq('id', userB.user.id);
			await safeDelete('bands', band.id);
		}
	});

	test("a gig carries its setlist's date and venue, and calling it off takes the date back", async ({
		page,
		testUser
	}) => {
		const band = await createBand(page, testUser.id);
		const date = dayAhead(10);
		const { data: set, error } = await adminClient
			.from('setlists')
			.insert({ user_id: testUser.id, band_id: band.id, name: 'Friday set' })
			.select()
			.single();
		if (error) throw new Error(error.message);
		try {
			await page.goto(`/bands/${band.id}/calendar`);
			await page.getByRole('button', { name: 'Add gig or practice' }).click();
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: 'Gig', exact: true }).click();
			await dialog.getByLabel('Date', { exact: true }).fill(date);
			await dialog.getByLabel('Starts').fill('21:00');
			await dialog.getByLabel(/^Venue/).fill('The Crown');
			await dialog.getByLabel(/^Setlist/).selectOption({ label: 'Friday set' });
			await dialog.getByRole('button', { name: 'Add', exact: true }).click();
			await expect(dialog).toBeHidden();

			await expect
				.poll(async () => {
					const { data } = await adminClient
						.from('setlists')
						.select('gig_date, venue')
						.eq('id', set.id)
						.single();
					return data;
				})
				.toEqual({ gig_date: date, venue: 'The Crown' });

			// On the set, the date is the calendar's to change
			await page.goto(`/bands/${band.id}/setlists/${set.id}`);
			await expect(page.getByTestId('setlist-gig')).toContainText('The Crown');
			await expect(page.getByRole('link', { name: 'Change on the calendar' })).toHaveAttribute(
				'href',
				`/bands/${band.id}/calendar?on=${date}`
			);
			await expect(page.getByLabel('Gig date')).toHaveCount(0);

			// Called off: the set loses the date, so it isn't left looking like a gig
			await openDay(page, band.id, date);
			await page
				.getByTestId('day-panel')
				.getByRole('button', { name: 'Remove Gig at The Crown' })
				.click();
			await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
			await expect
				.poll(async () => {
					const { data } = await adminClient
						.from('setlists')
						.select('gig_date')
						.eq('id', set.id)
						.single();
					return data?.gig_date;
				})
				.toBeNull();
		} finally {
			await safeDelete('bands', band.id);
		}
	});

	test('outsiders see nothing, and members only change their own days', async ({
		page,
		testUser
	}) => {
		const url = process.env.PUBLIC_SUPABASE_URL!;
		const publishableKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
		const makeClient = (): SupabaseClient =>
			createClient(url, publishableKey, {
				auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
			});
		async function signIn(client: SupabaseClient, email: string, password: string) {
			const { error } = await client.auth.signInWithPassword({ email, password });
			if (error) throw new Error(`Sign-in failed: ${error.message}`);
		}

		const band = await createBand(page, testUser.id);
		const member = await createTestUser(Date.now());
		const outsider = await createTestUser(Date.now() + 1);
		const owner = makeClient();
		const memberClient = makeClient();
		const outsiderClient = makeClient();
		const date = dayAhead(5);
		try {
			await join(band.id, member.id);
			await signIn(owner, testUser.email, testUser.password);
			await signIn(memberClient, member.email, member.password);
			await signIn(outsiderClient, outsider.email, outsider.password);
			await createBandEvent(band.id, testUser.id, { starts_on: date });

			// The member marks a day through the app's own route in the database
			const { error: markError } = await memberClient.rpc('mark_band_days_out', {
				p_band_id: band.id,
				p_from: date,
				p_to: date,
				p_note: 'work'
			});
			expect(markError).toBeNull();

			// The owner can read it, but can't free it or mark the member out
			const { data: seen } = await owner
				.from('band_unavailable_days')
				.select('user_id')
				.eq('band_id', band.id);
			expect(seen).toEqual([{ user_id: member.id }]);
			const { data: freed } = await owner
				.from('band_unavailable_days')
				.delete()
				.eq('user_id', member.id)
				.select('id');
			expect(freed).toEqual([]);
			const { error: forgeError } = await owner
				.from('band_unavailable_days')
				.insert({ band_id: band.id, user_id: member.id, day: dayAhead(6) });
			expect(forgeError).not.toBeNull();

			// Outside the band, there's no calendar at all
			const { data: events } = await outsiderClient
				.from('band_events')
				.select('id')
				.eq('band_id', band.id);
			expect(events).toEqual([]);
			const { data: days } = await outsiderClient
				.from('band_unavailable_days')
				.select('id')
				.eq('band_id', band.id);
			expect(days).toEqual([]);
			const { error: outsiderMark } = await outsiderClient.rpc('mark_band_days_out', {
				p_band_id: band.id,
				p_from: date,
				p_to: date
			});
			expect(outsiderMark).not.toBeNull();
			const { error: outsiderAdd } = await outsiderClient
				.from('band_events')
				.insert({ band_id: band.id, kind: 'gig', starts_on: date, created_by: outsider.id });
			expect(outsiderAdd).not.toBeNull();
		} finally {
			// Local only: a global sign-out would end the worker's own browser session too
			await Promise.all(
				[owner, memberClient, outsiderClient].map((c) => c.auth.signOut({ scope: 'local' }))
			);
			await deleteTestUser(member.id);
			await deleteTestUser(outsider.id);
			await safeDelete('bands', band.id);
		}
	});
});
