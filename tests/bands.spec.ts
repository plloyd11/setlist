import { test, expect } from './fixtures';
import { createSecondUser } from './helpers/multi-user';
import { createBand, createSetlist, createSong } from './helpers/factories';
import { safeDelete } from './helpers/cleanup';
import { adminClient } from './helpers/supabase-admin';
import { faker } from '@faker-js/faker';

test.describe('Band creation (BAND-01)', () => {
	test('should create a band via UI and redirect to band page', async ({ page }) => {
		const bandName = `${faker.music.genre()} ${faker.animal.type()}s`;

		await page.goto('/bands');
		await page.getByLabel('Create band').click();
		await page.getByPlaceholder('Band name...').fill(bandName);
		// exact: the "Create band" header button also matches the substring
		await page.getByRole('button', { name: 'Create', exact: true }).click();

		// Redirects to /bands/[id]
		await expect(page).toHaveURL(/\/bands\/.+/);

		// Band workspace nav rendered (exact: the dashboard's "Open calendar" also matches)
		await expect(page.getByRole('link', { name: 'Calendar', exact: true })).toBeVisible();

		// Cleanup: extract band ID from URL
		const bandId = page.url().split('/bands/')[1].split('/')[0].split('?')[0];
		await safeDelete('bands', bandId);
	});
});

test.describe('Band invite flow (BAND-02, BAND-03)', () => {
	test('should invite a second user and they can join via invite link', async ({
		page,
		browser,
		testUser
	}) => {
		// User A creates band via factory (faster setup)
		const band = await createBand(page, testUser.id);

		// User A generates invite link. Members live in Settings; the old page sends you there.
		await page.goto(`/bands/${band.id}/members`);
		await expect(page).toHaveURL(new RegExp(`/bands/${band.id}/settings#members$`));
		await page.getByRole('button', { name: /generate invite link/i }).click();

		const inviteInput = page.locator('#invite-url-input');
		await expect(inviteInput).toBeVisible();
		const inviteUrl = await inviteInput.inputValue();

		// User B joins via invite link
		const userB = await createSecondUser(browser);
		try {
			await userB.page.goto(inviteUrl);

			// Invite page shows band name
			await expect(userB.page.getByText(band.name)).toBeVisible();

			// Accept invite
			await userB.page.getByRole('button', { name: 'Join Band' }).click();

			// Redirected to band dashboard
			await expect(userB.page).toHaveURL(new RegExp(`/bands/${band.id}`));
		} finally {
			await userB.cleanup();
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Shared band songs (BAND-04)', () => {
	// Regression: the band_songs INSERT policy once subqueried songs, whose
	// SELECT policy subqueries band_songs back — Postgres rejected every
	// share with 42P17 ("infinite recursion detected in policy"). Must go
	// through the UI: inserting via adminClient bypasses RLS and hides this.
	test('should share a song from the personal library via the UI', async ({ page, testUser }) => {
		const band = await createBand(page, testUser.id);
		const songTitle = `UI Shared ${faker.string.alphanumeric(6)}`;
		await createSong(page, testUser.id, { title: songTitle });

		try {
			await page.goto(`/bands/${band.id}/songs`);
			await page.getByRole('button', { name: 'Share from Library' }).first().click();
			await page
				.locator('form', { hasText: songTitle })
				.getByRole('button', { name: 'Share', exact: true })
				.click();

			await expect(page.getByText('Song shared to band')).toBeVisible();

			// Song now renders in the band library list (picker removes it)
			await expect(page.getByText(songTitle)).toBeVisible();
		} finally {
			await safeDelete('bands', band.id);
		}
	});

	test('should show shared songs to both band members', async ({ page, browser, testUser }) => {
		// Create band and add User B as member via admin API
		const band = await createBand(page, testUser.id);
		const userB = await createSecondUser(browser);

		try {
			// Add User B as band member directly via admin API
			await adminClient
				.from('band_members')
				.insert({ band_id: band.id, user_id: userB.user.id, role: 'member' });

			// Create a song for User A
			const songTitle = `Shared Song ${faker.string.alphanumeric(6)}`;
			const song = await createSong(page, testUser.id, { title: songTitle });

			// Share song to band via admin API
			await adminClient
				.from('band_songs')
				.insert({ band_id: band.id, song_id: song.id, added_by: testUser.id });

			// User A sees shared song on band songs page
			await page.goto(`/bands/${band.id}/songs`);
			await expect(page.getByText(songTitle)).toBeVisible();

			// User B also sees shared song on band songs page
			await userB.page.goto(`/bands/${band.id}/songs`);
			await expect(userB.page.getByText(songTitle)).toBeVisible();
		} finally {
			await userB.cleanup();
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Band setlist collaboration (BAND-05)', () => {
	test('should allow both members to see band setlists', async ({ page, browser, testUser }) => {
		// Create band and add User B as member via admin API
		const band = await createBand(page, testUser.id);
		const userB = await createSecondUser(browser);

		try {
			// Add User B as band member directly via admin API
			await adminClient
				.from('band_members')
				.insert({ band_id: band.id, user_id: userB.user.id, role: 'member' });

			// User A creates a setlist via UI
			const setlistName = `Set ${faker.string.alphanumeric(6)}`;
			await page.goto(`/bands/${band.id}/setlists`);
			await page.getByLabel('New setlist').click();
			await page.getByPlaceholder('Setlist name...').fill(setlistName);
			await page.getByRole('button', { name: 'Create' }).click();

			// Wait for the post-submit redirect to the setlist detail page before
			// navigating away -- an immediate goto() can cancel the form POST
			await expect(page).toHaveURL(new RegExp(`/bands/${band.id}/setlists/.+`));

			// Navigate back to setlists list to verify
			await page.goto(`/bands/${band.id}/setlists`);
			await expect(page.getByText(setlistName)).toBeVisible();

			// User B navigates to band setlists and sees the same setlist
			await userB.page.goto(`/bands/${band.id}/setlists`);
			await expect(userB.page.getByText(setlistName)).toBeVisible();
		} finally {
			await userB.cleanup();
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Moving a personal set to a band', () => {
	test('moves the set and shares the songs the band lacks', async ({ page, testUser }) => {
		const band = await createBand(page, testUser.id);
		const shared = await createSong(page, testUser.id);
		const unshared = await createSong(page, testUser.id);
		const setlist = await createSetlist(page, testUser.id);

		try {
			// One song is already the band's: it mustn't be linked twice
			await adminClient
				.from('band_songs')
				.insert({ band_id: band.id, song_id: shared.id, added_by: testUser.id });
			const { error } = await adminClient.from('setlist_songs').insert([
				{ setlist_id: setlist.id, song_id: shared.id, position: 0 },
				{ setlist_id: setlist.id, gap_seconds: 30, gap_label: 'Tune', position: 1 },
				{ setlist_id: setlist.id, song_id: unshared.id, position: 2 }
			]);
			if (error) throw new Error(`Setup setlist_songs failed: ${error.message}`);

			await page.goto(`/setlists/${setlist.id}`);
			await page.getByRole('button', { name: 'Move to band' }).click();
			const dialog = page.getByRole('dialog', { name: 'Move to a band' });
			await dialog.getByLabel('Band').selectOption({ label: band.name });
			await dialog.getByRole('button', { name: `Move to ${band.name}` }).click();

			await expect(page).toHaveURL(new RegExp(`/bands/${band.id}/setlists/${setlist.id}`));
			await expect(page.getByText(unshared.title).first()).toBeVisible();

			const { data: moved } = await adminClient
				.from('setlists')
				.select('band_id, user_id')
				.eq('id', setlist.id)
				.single();
			expect(moved).toEqual({ band_id: band.id, user_id: testUser.id });
			const { data: links } = await adminClient
				.from('band_songs')
				.select('song_id')
				.eq('band_id', band.id);
			expect((links ?? []).map((l) => l.song_id).sort()).toEqual([shared.id, unshared.id].sort());
		} finally {
			await safeDelete('setlists', setlist.id);
			await safeDelete('bands', band.id);
			await safeDelete('songs', shared.id);
			await safeDelete('songs', unshared.id);
		}
	});

	test("won't move a set holding someone else's song", async ({ page, browser, testUser }) => {
		const band = await createBand(page, testUser.id);
		const userB = await createSecondUser(browser);
		let otherBandId: string | null = null;
		let theirSongId: string | null = null;
		const setlist = await createSetlist(page, testUser.id);

		try {
			// B's song reaches the test user through a second band they're both in
			const { data: otherBand } = await adminClient
				.from('bands')
				.insert({ owner_id: userB.user.id, name: `Other ${faker.string.alphanumeric(6)}` })
				.select()
				.single();
			otherBandId = otherBand!.id;
			await adminClient.from('band_members').insert([
				{ band_id: otherBandId, user_id: userB.user.id, role: 'owner' },
				{ band_id: otherBandId, user_id: testUser.id, role: 'member' }
			]);
			const title = `Theirs ${faker.string.alphanumeric(6)}`;
			const { data: theirSong } = await adminClient
				.from('songs')
				.insert({ user_id: userB.user.id, title, duration_seconds: 200 })
				.select()
				.single();
			theirSongId = theirSong!.id;
			await adminClient
				.from('band_songs')
				.insert({ band_id: otherBandId, song_id: theirSongId, added_by: userB.user.id });
			await adminClient
				.from('setlist_songs')
				.insert({ setlist_id: setlist.id, song_id: theirSongId, position: 0 });

			await page.goto(`/setlists/${setlist.id}`);
			await page.getByRole('button', { name: 'Move to band' }).click();
			const dialog = page.getByRole('dialog', { name: 'Move to a band' });
			await dialog.getByLabel('Band').selectOption({ label: band.name });
			await dialog.getByRole('button', { name: `Move to ${band.name}` }).click();

			await expect(dialog.getByRole('alert')).toContainText(title);
			const { data: still } = await adminClient
				.from('setlists')
				.select('band_id')
				.eq('id', setlist.id)
				.single();
			expect(still?.band_id).toBeNull();
		} finally {
			await safeDelete('setlists', setlist.id);
			await safeDelete('bands', band.id);
			if (otherBandId) await safeDelete('bands', otherBandId);
			if (theirSongId) await safeDelete('songs', theirSongId);
			await userB.cleanup();
		}
	});
});
