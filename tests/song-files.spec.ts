/**
 * Song charts & tabs E2E tests (FILE-01..02).
 *
 * REQUIRES migration 20260612023803_create_song_files.sql to be applied
 * (song_files table + the private 'song-files' storage bucket),
 * and 20261209133251_band_members_add_song_files.sql for FILE-02 (members add
 * charts).
 *
 * Uploads go through the real dropzone (signed-URL PUT direct to storage,
 * then the uploadFile action records the row) — same flow as production.
 */
import { test, expect } from './fixtures';
import { createBand, createSong, createSongFile } from './helpers/factories';
import { safeDelete, cleanupSongFiles } from './helpers/cleanup';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

const PDF_FIXTURE = 'tests/fixtures/sample.pdf';

test.describe('Song charts upload and manage (FILE-01)', () => {
	test('owner uploads a chart via the panel, renames its label, and deletes it', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Chart Song' });

		try {
			await page.getByText('Chart Song').click();
			const panel = page.getByRole('dialog');
			await expect(panel).toBeVisible();
			await expect(panel.getByText('No charts yet')).toBeVisible();

			// The panel has two hidden file inputs — the chart one accepts .pdf
			await panel.locator('input[type="file"][accept*=".pdf"]').setInputFiles(PDF_FIXTURE);
			await panel.getByRole('button', { name: 'Upload chart' }).click();

			// Row appears after the storage PUT + metadata save round-trip
			await expect(panel.getByText('sample.pdf')).toBeVisible({ timeout: 15_000 });
			await expect(panel.getByText('1 chart')).toBeVisible();

			// Rename the label (the only mutable field)
			await panel.getByLabel('Rename sample.pdf').click();
			// exact: the upload form's 'Label, e.g. "Rhythm tab" (optional)' also matches
			await panel
				.getByPlaceholder('Label, e.g. "Rhythm tab"', { exact: true })
				.fill('Chorus chart');
			await panel.getByLabel('Save label').click();
			await expect(panel.getByText('Chorus chart')).toBeVisible();

			// Delete through the confirm dialog
			await panel.getByLabel('Delete Chorus chart').click();
			await page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
			await expect(panel.getByText('No charts yet')).toBeVisible();
		} finally {
			await cleanupSongFiles(song.id);
			await safeDelete('songs', song.id);
		}
	});
});

test.describe('Song charts in a band (FILE-02)', () => {
	test('band member opens charts, adds their own, and manages only theirs', async ({
		page,
		browser,
		testUser
	}) => {
		const band = await createBand(page, testUser.id);
		const song = await createSong(page, testUser.id, { title: 'Shared Chart Song' });
		const file = await createSongFile(song.id, { label: 'Lead sheet', uploaded_by: testUser.id });
		const userB = await createSecondUser(browser);

		try {
			const { error: linkError } = await adminClient
				.from('band_songs')
				.insert({ band_id: band.id, song_id: song.id, added_by: testUser.id });
			if (linkError) throw new Error(`Setup band_songs failed: ${linkError.message}`);
			const { error: memberError } = await adminClient
				.from('band_members')
				.insert({ band_id: band.id, user_id: userB.user.id, role: 'member' });
			if (memberError) throw new Error(`Setup band_members failed: ${memberError.message}`);

			await userB.page.goto(`/bands/${band.id}/songs`);
			await userB.page.getByText('Shared Chart Song').click();
			const panel = userB.page.getByRole('dialog');
			await expect(panel).toBeVisible();

			// The owner's chart is listed, and stays the owner's to rename or delete
			await expect(panel.getByText('Lead sheet')).toBeVisible();
			await expect(panel.getByLabel('Rename Lead sheet')).not.toBeVisible();
			await expect(panel.getByLabel('Delete Lead sheet')).not.toBeVisible();
			// Charts are the band's now. (Rehearsal audio is still the owner's, and says so.)
			await expect(panel.getByText("Only the song's owner can upload charts")).toHaveCount(0);

			// Open mints a signed URL through the member's RLS-scoped client.
			// Headless Chromium has no PDF viewer, so the popup's navigation turns
			// into a download and aborts (ERR_ABORTED) — assert the signed-URL
			// navigation request instead of waiting for the page to load.
			const signedNav = userB.page
				.context()
				.waitForEvent(
					'request',
					(r) => r.isNavigationRequest() && r.url().includes('/object/sign/')
				);
			const popupPromise = userB.page.waitForEvent('popup');
			await panel.getByLabel('Open Lead sheet').click();
			await popupPromise;
			const req = await signedNav;
			expect(req.url()).toContain(`/storage/v1/object/sign/song-files/songs/${song.id}/`);

			// Any member can add a chart. With no label its row is named by the file,
			// so "Delete sample.pdf" is the member's row, not the owner's Lead sheet.
			await panel.locator('input[type="file"][accept*=".pdf"]').setInputFiles(PDF_FIXTURE);
			await panel.getByRole('button', { name: 'Upload chart' }).click();
			await expect(panel.getByLabel('Delete sample.pdf')).toBeVisible({ timeout: 15_000 });
			await expect(panel.getByText('2 charts')).toBeVisible();
			await expect(panel.getByLabel('Rename sample.pdf')).toBeVisible();

			// ...and delete the one they added, storage object included
			await panel.getByLabel('Delete sample.pdf').click();
			await userB.page.locator('dialog').getByRole('button', { name: 'Delete' }).click();
			await expect(panel.getByText('1 chart')).toBeVisible();
			await expect(panel.getByText('Lead sheet')).toBeVisible();
			const { data: left } = await adminClient.storage.from('song-files').list(`songs/${song.id}`);
			expect((left ?? []).map((o) => `songs/${song.id}/${o.name}`)).toEqual([file.storage_path]);
		} finally {
			await userB.cleanup();
			await safeDelete('song_files', file.id);
			await cleanupSongFiles(song.id);
			await safeDelete('songs', song.id);
			await safeDelete('bands', band.id);
		}
	});
});
