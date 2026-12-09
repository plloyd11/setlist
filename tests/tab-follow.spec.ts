/**
 * A tab that follows the recording: lined up on the shed screen, saved for the band,
 * and following again on the next visit.
 *
 * Nothing is played. The recording is moved with the arrow keys (5 s a press) and the
 * tab's own time readout says where alphaTab puts it. sample.gp is four bars of 4/4
 * at 120, eight seconds, so with bar 1 at 0:05 of the mix, 0:10 is 0:05 into the tab.
 * The mix is a generated 30 s WAV, served locally because Chromium under Playwright
 * aborts intercepted media requests.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createSong, createSongTabFile } from './helpers/factories';
import { cleanupSongAudio, cleanupSongFiles, safeDelete } from './helpers/cleanup';
import { FAKE_PEAKS, makeWav, serveSongAudioLocally, serveWav } from './helpers/audio-server';
import { adminClient } from './helpers/supabase-admin';

async function addMix(songId: string, wav: Buffer) {
	const storagePath = `songs/${songId}/${crypto.randomUUID()}.wav`;
	const { error: uploadError } = await adminClient.storage
		.from('song-audio')
		.upload(storagePath, wav, { contentType: 'audio/wav' });
	if (uploadError) throw new Error(uploadError.message);
	const { data, error } = await adminClient
		.from('song_audio')
		.insert({
			song_id: songId,
			label: 'Full mix',
			storage_path: storagePath,
			file_name: 'mix.wav',
			mime_type: 'audio/wav',
			file_size_bytes: wav.length,
			duration_seconds: 30,
			waveform_peaks: FAKE_PEAKS
		})
		.select()
		.single();
	if (error) throw new Error(error.message);
	return data;
}

/** Five seconds on, as the shed screen's → does */
async function forward(page: Page, presses = 1) {
	await page.getByRole('heading', { name: 'Follow Song' }).click();
	for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowRight');
}

test.describe('Tab follows the recording', () => {
	test('is lined up by bar 1 and a tap, saved for the band, and follows on the next visit', async ({
		page,
		testUser
	}) => {
		const wav = makeWav(30);
		const server = await serveWav(wav);
		await serveSongAudioLocally(page, server.port);
		const song = await createSong(page, testUser.id, { title: 'Follow Song' });
		try {
			const chart = await createSongTabFile(song.id);
			const mix = await addMix(song.id, wav);
			await page.goto(`/songs/${song.id}/practice`);

			const tab = page.getByRole('region', { name: 'Tab player' });
			const followButton = tab.getByRole('button', { name: 'Follow the recording' });
			const time = tab.getByTestId('tab-time');
			await expect(followButton).toBeEnabled({ timeout: 30_000 });
			await expect(page.getByRole('slider', { name: 'Seek' })).toBeVisible();

			// Following: the tab's own transport goes, and with nothing lined up, Line up opens
			await followButton.click();
			await expect(followButton).toHaveAttribute('aria-pressed', 'true');
			await expect(tab.getByRole('button', { name: 'Play tab' })).toHaveCount(0);
			const lineUp = tab.getByRole('group', { name: 'Line up' });
			const status = lineUp.getByTestId('tab-sync-status');
			await expect(status).toHaveText('Not lined up yet');

			// Bar 1 at 0:05 of the mix
			await forward(page);
			await lineUp.getByRole('button', { name: 'Bar 1 is here' }).click();
			await expect(status).toContainText('Lined up at 1 point');
			await expect(time).toHaveText(/^0:00 \/ 0:08$/);

			// The tab is where the recording is: 0:10 of the mix is 0:05 into the tab
			await forward(page);
			await expect(time).toHaveText(/^0:05 \/ 0:08$/);

			// 10 ms earlier puts 0:10 of the mix just past halfway through bar 3, so a tap
			// there pins the nearest downbeat, bar 4 (0:06 of the tab), to 0:10
			await lineUp.getByRole('button', { name: 'Earlier by 10 ms' }).click();
			await expect(time).toHaveText(/^0:05 \/ 0:08$/);
			await lineUp.getByRole('button', { name: 'Tap downbeat' }).click();
			await expect(status).toContainText('Lined up at 2 points');
			await expect(time).toHaveText(/^0:06 \/ 0:08$/);
			// Undo goes back a step at a time: the tap, then the nudge, to bar 1 at 0:05
			const undo = lineUp.getByRole('button', { name: 'Undo tap' });
			await undo.click();
			await expect(status).toContainText('Lined up at 1 point');
			await expect(time).toHaveText(/^0:05 \/ 0:08$/);
			await undo.click();
			await expect(status).toContainText('Lined up at 1 point');

			// Saved for everyone who can see the song
			await expect(status).toContainText('Saved for the band');
			const { data: saved } = await adminClient
				.from('tab_sync_maps')
				.select('song_id, points')
				.eq('song_file_id', chart.id)
				.eq('song_audio_id', mix.id)
				.single();
			expect(saved?.song_id).toBe(song.id);
			expect(saved?.points).toHaveLength(1);
			expect(saved?.points[0]).toMatchObject({ barIndex: 0, barOccurence: 0 });
			expect(Math.abs(saved!.points[0].millisecondOffset - 5000)).toBeLessThan(100);

			// Put away and opened again, the tab starts from the map just saved
			const chip = page.getByRole('button', { name: 'sample.gp' });
			await chip.click();
			await expect(tab).toHaveCount(0);
			await chip.click();
			await expect(followButton).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
			await expect(tab.getByRole('group', { name: 'Line up' })).toHaveCount(0);

			// Next visit: it follows straight away, lined up, with Line up put away
			await page.reload();
			await expect(followButton).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
			await expect(tab.getByRole('group', { name: 'Line up' })).toHaveCount(0);
			await forward(page, 2);
			await expect(time).toHaveText(/^0:05 \/ 0:08$/);

			// Switched off, the tab plays itself again
			await followButton.click();
			await expect(followButton).toHaveAttribute('aria-pressed', 'false');
			await expect(tab.getByRole('button', { name: 'Play tab' })).toBeVisible();
		} finally {
			server.close();
			await cleanupSongAudio(song.id);
			await cleanupSongFiles(song.id);
			await safeDelete('songs', song.id);
		}
	});
});
