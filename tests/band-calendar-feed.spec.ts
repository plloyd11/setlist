/**
 * A band calendar's subscribe link: what calendar apps fetch, with no sign-in.
 *
 * REQUIRES migration 20261207120000_create_band_calendar.sql.
 */
import { createClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures';
import { createTestUser, deleteTestUser } from './helpers/auth';
import { safeDelete } from './helpers/cleanup';
import { createBand, createBandEvent } from './helpers/factories';
import { adminClient } from './helpers/supabase-admin';

const BASE_URL = 'http://localhost:5173';

function dayAhead(days: number): string {
	const when = new Date(Date.now() + days * 86_400_000);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
}

test.describe('Calendar feed', () => {
	test('the link serves the calendar to an app with no session, and a reset retires it', async ({
		page,
		playwright,
		testUser
	}) => {
		const band = await createBand(page, testUser.id, { name: `Feed Band ${Date.now()}` });
		const date = dayAhead(4);
		await createBandEvent(band.id, testUser.id, {
			kind: 'practice',
			title: 'Practice, loud',
			starts_on: date,
			start_time: '19:30',
			location: 'Room 4; upstairs'
		});
		// A calendar app has no cookies: a fresh request context stands in for it
		const app = await playwright.request.newContext({ baseURL: BASE_URL });
		try {
			await page.goto(`/bands/${band.id}/calendar`);
			await page.getByRole('button', { name: 'Get a subscribe link' }).click();
			const field = page.getByTestId('feed-url');
			await expect(field).toHaveValue(/\/share\/calendar\/[0-9a-f-]{36}\.ics$/);
			const link = new URL(await field.inputValue());

			const response = await app.get(link.pathname);
			expect(response.status()).toBe(200);
			expect(response.headers()['content-type']).toContain('text/calendar');
			const body = await response.text();
			expect(body).toContain('BEGIN:VCALENDAR');
			expect(body).toContain(`SUMMARY:Practice\\, loud · ${band.name}`);
			expect(body).toContain('LOCATION:Room 4\\; upstairs');
			expect(body).toContain(`DTSTART:${date.replaceAll('-', '')}T193000`);

			// A reset makes a new link, and the old one stops answering
			await page.getByRole('button', { name: 'reset it' }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Reset link' }).click();
			await expect(field).not.toHaveValue(link.href);
			const fresh = new URL(await field.inputValue());
			expect((await app.get(link.pathname)).status()).toBe(404);
			expect((await app.get(fresh.pathname)).status()).toBe(200);

			// Not a link at all
			expect((await app.get('/share/calendar/not-a-token.ics')).status()).toBe(404);
		} finally {
			await app.dispose();
			await safeDelete('bands', band.id);
		}
	});

	test("a member's link stops working once they leave the band", async ({ page, testUser }) => {
		const band = await createBand(page, testUser.id);
		const member = await createTestUser(Date.now());
		const client = createClient(
			process.env.PUBLIC_SUPABASE_URL!,
			process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
			{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
		);
		try {
			await adminClient
				.from('band_members')
				.insert({ band_id: band.id, user_id: member.id, role: 'member' });
			const { error: signInError } = await client.auth.signInWithPassword({
				email: member.email,
				password: member.password
			});
			expect(signInError).toBeNull();

			const { data: feed, error } = await client
				.from('band_calendar_feeds')
				.insert({ band_id: band.id })
				.select('token')
				.single();
			expect(error).toBeNull();
			const path = `/share/calendar/${feed!.token}.ics`;

			const before = await page.request.get(path);
			expect(before.status()).toBe(200);

			await adminClient
				.from('band_members')
				.delete()
				.eq('band_id', band.id)
				.eq('user_id', member.id);
			const after = await page.request.get(path);
			expect(after.status()).toBe(404);
		} finally {
			await client.auth.signOut({ scope: 'local' });
			await deleteTestUser(member.id);
			await safeDelete('bands', band.id);
		}
	});
});
