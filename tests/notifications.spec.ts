/**
 * Notifications and tagging in the band area.
 *
 * REQUIRES migration 20261128050000_create_notifications.sql (the notifications table,
 * track_comments.mentions and the track_comments_notify trigger).
 */
import { test, expect } from './fixtures';
import { createClient } from '@supabase/supabase-js';
import { createTestUser, deleteTestUser } from './helpers/auth';
import { cleanupTrackAudio, safeDelete } from './helpers/cleanup';
import { createBand, createTrack, createTrackComment, createTrackData } from './helpers/factories';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

async function nameUser(userId: string, displayName: string) {
	const { error } = await adminClient
		.from('profiles')
		.upsert({ id: userId, display_name: displayName });
	if (error) throw new Error(`Could not name the test user: ${error.message}`);
}

async function join(bandId: string, userId: string) {
	await adminClient
		.from('band_members')
		.insert({ band_id: bandId, user_id: userId, role: 'member' });
}

async function notificationsFor(userId: string, bandId: string) {
	const { data } = await adminClient
		.from('notifications')
		.select('kind, read_at, actor_id, comment_id, track_id')
		.eq('user_id', userId)
		.eq('band_id', bandId)
		.order('created_at');
	return data ?? [];
}

test.describe('Notifications', () => {
	test('tagging a bandmate tells them, and opening the demo reads it', async ({
		page,
		browser,
		testUser
	}) => {
		const stamp = Date.now();
		const ownerName = `Pete ${stamp}`;
		const band = await createBand(page, testUser.id);
		const track = await createTrack(page, band.id, testUser.id);
		const userB = await createSecondUser(browser);
		try {
			await join(band.id, userB.user.id);
			await nameUser(testUser.id, ownerName);
			await nameUser(userB.user.id, `Numba ${stamp}`);

			// B writes a comment, and an @ offers the band by name
			await userB.page.goto(`/bands/${band.id}/demos/${track.id}`);
			const field = userB.page.getByRole('textbox', { name: 'Feedback' });
			await field.pressSequentially('Love this bit @pet');
			const option = userB.page.getByRole('option', { name: ownerName });
			await expect(option).toBeVisible();
			// Nobody tags themselves
			await expect(userB.page.getByRole('option', { name: `Numba ${stamp}` })).toHaveCount(0);
			await field.press('Enter');
			await expect(field).toHaveValue(`Love this bit @${ownerName} `);
			await field.pressSequentially('what do you think?');
			await userB.page.getByRole('button', { name: 'Comment', exact: true }).click();

			// The tag stands out in the posted comment
			await expect(userB.page.getByTestId('comment-tag')).toHaveText(`@${ownerName}`);

			const { data: comment } = await adminClient
				.from('track_comments')
				.select('id, mentions')
				.eq('version_id', track.version.id)
				.single();
			expect(comment?.mentions).toEqual([testUser.id]);

			// The owner was tagged; the author hears nothing about their own comment
			await expect
				.poll(() => notificationsFor(testUser.id, band.id))
				.toMatchObject([{ kind: 'mention', actor_id: userB.user.id, read_at: null }]);
			expect(await notificationsFor(userB.user.id, band.id)).toEqual([]);

			// It's waiting in the rail and on the band's tab
			await page.goto('/bands');
			await expect(page.getByTestId('nav-unread')).toHaveText(/^1\s*unread$/);
			await page.goto(`/bands/${band.id}/notifications`);
			await expect(page.getByTestId('band-unread').first()).toHaveText(/^1\s*unread$/);
			const row = page.getByRole('link', { name: new RegExp(`Numba ${stamp} tagged you on`) });
			await expect(row).toContainText(track.title);
			await expect(row).toContainText('what do you think?');

			// Its link goes to the comment, and being there is reading it
			await row.click();
			await expect(page).toHaveURL(
				new RegExp(`/demos/${track.id}\\?version=1&comment=${comment!.id}`)
			);
			await expect(page.locator(`#track-comment-${comment!.id}`)).toBeInViewport();
			await expect
				.poll(async () => (await notificationsFor(testUser.id, band.id))[0]?.read_at)
				.not.toBeNull();
			await expect(page.getByTestId('nav-unread')).toHaveCount(0);

			// A tag of the reader is drawn stronger than a tag of anyone else
			await expect(page.getByTestId('comment-tag')).toHaveClass(/bg-accent/);
		} finally {
			await userB.cleanup();
			await adminClient.from('profiles').delete().eq('id', testUser.id);
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});

	test('a comment tells the band, a reply tells who it answers, and Mark all read clears them', async ({
		page,
		browser,
		testUser
	}) => {
		const band = await createBand(page, testUser.id);
		const track = await createTrackData(band.id, testUser.id);
		const userB = await createSecondUser(browser);
		const userC = await createTestUser(Date.now() + 1);
		try {
			await join(band.id, userB.user.id);
			await join(band.id, userC.id);

			// B comments: everyone else in the band hears about it
			const comment = await createTrackComment(track.version.id, userB.user.id, {
				body: 'Bridge drags a little'
			});
			expect(await notificationsFor(testUser.id, band.id)).toMatchObject([{ kind: 'comment' }]);
			expect(await notificationsFor(userC.id, band.id)).toMatchObject([{ kind: 'comment' }]);
			expect(await notificationsFor(userB.user.id, band.id)).toEqual([]);

			// The owner replies: to B it's a reply, to C it's one more comment
			await createTrackComment(track.version.id, testUser.id, {
				body: 'Agreed, I rushed it',
				parent_id: comment.id,
				timestamp_seconds: null
			});
			expect(await notificationsFor(userB.user.id, band.id)).toMatchObject([{ kind: 'reply' }]);
			expect((await notificationsFor(userC.id, band.id)).map((n) => n.kind)).toEqual([
				'comment',
				'comment'
			]);

			// A tag of someone outside the band is ignored, whatever was sent
			const outsider = await createTestUser(Date.now() + 2);
			try {
				await createTrackComment(track.version.id, userB.user.id, {
					body: 'Sneaky',
					mentions: [outsider.id]
				});
				const { count } = await adminClient
					.from('notifications')
					.select('id', { count: 'exact', head: true })
					.eq('user_id', outsider.id);
				expect(count).toBe(0);
			} finally {
				await deleteTestUser(outsider.id);
			}

			// The demos list says how much has been said
			await page.goto(`/bands/${band.id}/demos`);
			await expect(page.getByRole('link', { name: new RegExp(track.title) })).toContainText(
				/3\s*comments/
			);

			// The owner has two waiting (B's comment and B's second), and clears them at once
			await page.goto(`/bands/${band.id}/notifications`);
			await expect(page.getByText('2 unread')).toBeVisible();
			await page.getByRole('button', { name: 'Mark all read' }).click();
			await expect(page.getByRole('button', { name: 'Mark all read' })).toHaveCount(0);
			await expect(page.getByTestId('nav-unread')).toHaveCount(0);
			expect((await notificationsFor(testUser.id, band.id)).every((n) => n.read_at)).toBe(true);

			// Deleting a comment takes its notifications with it
			await adminClient.from('track_comments').delete().eq('id', comment.id);
			expect(await notificationsFor(userC.id, band.id)).toHaveLength(1);
		} finally {
			await userB.cleanup();
			await deleteTestUser(userC.id);
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});

	test("nobody reads or writes anyone else's notifications", async ({ page, testUser }) => {
		const url = process.env.PUBLIC_SUPABASE_URL!;
		const publishableKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
		const band = await createBand(page, testUser.id);
		const track = await createTrackData(band.id, testUser.id);
		const member = await createTestUser(Date.now());
		const client = createClient(url, publishableKey, {
			auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
		});
		try {
			await join(band.id, member.id);
			const { error: signInError } = await client.auth.signInWithPassword({
				email: member.email,
				password: member.password
			});
			if (signInError) throw new Error(`Member sign-in failed: ${signInError.message}`);

			// The member comments, so the owner has a notification that isn't the member's
			const comment = await createTrackComment(track.version.id, member.id);
			const [owners] = await notificationsFor(testUser.id, band.id);
			expect(owners).toBeTruthy();

			const { data: seen } = await client.from('notifications').select('id');
			expect(seen ?? []).toEqual([]);

			// Marking someone else's read changes nothing
			await client
				.from('notifications')
				.update({ read_at: new Date().toISOString() })
				.eq('comment_id', comment.id);
			expect((await notificationsFor(testUser.id, band.id))[0].read_at).toBeNull();

			// Rows only come from the trigger: nobody can write one for a bandmate
			const { error: insertError } = await client.from('notifications').insert({
				user_id: testUser.id,
				actor_id: member.id,
				band_id: band.id,
				track_id: track.id,
				comment_id: comment.id,
				kind: 'mention'
			});
			expect(insertError).not.toBeNull();

			// Their own can be marked read, and nothing else about it changed
			await createTrackComment(track.version.id, testUser.id);
			const { data: mine } = await client.from('notifications').select('id, kind');
			expect(mine).toHaveLength(1);
			const { error: kindError } = await client
				.from('notifications')
				.update({ kind: 'mention' })
				.eq('id', mine![0].id);
			expect(kindError).not.toBeNull();
			const { error: readError } = await client
				.from('notifications')
				.update({ read_at: new Date().toISOString() })
				.eq('id', mine![0].id);
			expect(readError).toBeNull();

			// Out of the band, its notifications are out of reach too
			await adminClient
				.from('band_members')
				.delete()
				.eq('band_id', band.id)
				.eq('user_id', member.id);
			const { data: after } = await client.from('notifications').select('id');
			expect(after ?? []).toEqual([]);
		} finally {
			await deleteTestUser(member.id);
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Calendar notifications', () => {
	function dayAhead(days: number): string {
		const when = new Date(Date.now() + days * 86_400_000);
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
	}

	async function calendarNewsFor(userId: string, bandId: string) {
		const { data } = await adminClient
			.from('notifications')
			.select('kind, read_at, actor_id, event_id, detail')
			.eq('user_id', userId)
			.eq('band_id', bandId)
			.like('kind', 'event_%')
			.order('created_at');
		return data ?? [];
	}

	test('booking, moving and calling off a gig tells the band, once each', async ({
		page,
		browser,
		testUser
	}) => {
		// Two people and a dozen page loads: about 20s alone, more beside other workers
		test.setTimeout(60_000);
		const stamp = Date.now();
		const band = await createBand(page, testUser.id);
		const userB = await createSecondUser(browser);
		const first = dayAhead(8);
		const second = dayAhead(9);
		const third = dayAhead(10);
		try {
			await join(band.id, userB.user.id);
			await nameUser(testUser.id, `Pete ${stamp}`);

			// The owner books a gig through the app
			await page.goto(`/bands/${band.id}/calendar`);
			await page.getByRole('button', { name: 'Add gig or practice' }).click();
			const dialog = page.getByRole('dialog');
			await dialog.getByRole('button', { name: 'Gig', exact: true }).click();
			await dialog.getByLabel('Date', { exact: true }).fill(first);
			await dialog.getByLabel(/^Venue/).fill('The Crown');
			await dialog.getByRole('button', { name: 'Add', exact: true }).click();
			await expect(dialog).toBeHidden();

			await expect
				.poll(() => calendarNewsFor(userB.user.id, band.id))
				.toMatchObject([
					{ kind: 'event_added', actor_id: testUser.id, detail: { starts_on: first } }
				]);
			expect(await calendarNewsFor(testUser.id, band.id)).toEqual([]);

			// B sees it, and it goes to the day
			await userB.page.goto(`/bands/${band.id}/notifications`);
			const row = userB.page.getByRole('link', {
				name: new RegExp(`Pete ${stamp} added a gig on`)
			});
			await expect(row).toContainText('The Crown');
			await expect(row).toHaveAttribute('href', `/bands/${band.id}/calendar?on=${first}`);

			// Opening the calendar is reading it
			await row.click();
			await expect
				.poll(async () => (await calendarNewsFor(userB.user.id, band.id))[0]?.read_at)
				.not.toBeNull();
			await expect(userB.page.getByTestId('nav-unread')).toHaveCount(0);

			// Moved twice before B looks: one row, from where B last saw it to where it is now
			for (const date of [second, third]) {
				await page.goto(`/bands/${band.id}/calendar?on=${date === second ? first : second}`);
				await page
					.getByTestId('day-panel')
					.getByRole('button', { name: 'Edit Gig at The Crown' })
					.click();
				await dialog.getByLabel('Date', { exact: true }).fill(date);
				await dialog.getByRole('button', { name: 'Save', exact: true }).click();
				await expect(dialog).toBeHidden();
			}
			await expect
				.poll(async () =>
					(await calendarNewsFor(userB.user.id, band.id)).filter((n) => n.kind === 'event_moved')
				)
				.toMatchObject([{ read_at: null, detail: { starts_on: third, was_starts_on: first } }]);

			// Called off: the unread move gives way to the cancellation
			await page.goto(`/bands/${band.id}/calendar?on=${third}`);
			await page
				.getByTestId('day-panel')
				.getByRole('button', { name: 'Remove Gig at The Crown' })
				.click();
			await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
			await expect
				.poll(async () =>
					(await calendarNewsFor(userB.user.id, band.id))
						.filter((n) => !n.read_at)
						.map((n) => n.kind)
				)
				.toEqual(['event_cancelled']);

			await userB.page.goto(`/bands/${band.id}/notifications`);
			await expect(
				userB.page.getByRole('link', { name: new RegExp(`Pete ${stamp} called off the gig on`) })
			).toBeVisible();
		} finally {
			await userB.cleanup();
			await adminClient.from('profiles').delete().eq('id', testUser.id);
			await safeDelete('bands', band.id);
		}
	});
});
