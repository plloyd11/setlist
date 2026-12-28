/**
 * The section board: with no chart up, the shed screen's sections go under the big
 * waveform, with the speeds each one is clean at and a note to see while it plays.
 *
 * Nothing here plays audio. As in practice-sections.spec.ts, the playhead moves 5s a
 * press on a 30s file, so marks land on whole seconds.
 */
import crypto from 'node:crypto';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createSong, createSongFile } from './helpers/factories';
import { adminClient } from './helpers/supabase-admin';
import { safeDelete, cleanupSongAudio, cleanupSongFiles } from './helpers/cleanup';
import { makeWav } from './helpers/audio-server';

const DAY = 86_400_000;

async function addThirtySeconds(songId: string) {
	const wav = makeWav(30);
	const storagePath = `songs/${songId}/${crypto.randomUUID()}.wav`;
	const { error: uploadError } = await adminClient.storage
		.from('song-audio')
		.upload(storagePath, wav, { contentType: 'audio/wav' });
	if (uploadError) throw new Error(uploadError.message);
	const { error } = await adminClient.from('song_audio').insert({
		song_id: songId,
		label: 'Full mix',
		storage_path: storagePath,
		file_name: 'thirty.wav',
		mime_type: 'audio/wav',
		file_size_bytes: wav.length,
		duration_seconds: 30,
		waveform_peaks: Array.from({ length: 100 }, (_, i) => Math.abs(Math.sin(i / 5)))
	});
	if (error) throw new Error(error.message);
}

const VERSE = { id: 'verse', label: 'Verse', start: 0, end: 10 };
const CHORUS = { id: 'chorus', label: 'Chorus', start: 10, end: 30 };

/** Open the song with a map (and marks) already kept in this browser */
async function openWith(page: Page, songId: string, title: string, prefs: object) {
	await page.goto(`/songs/${songId}/practice`);
	await page.evaluate(
		([id, saved]) =>
			localStorage.setItem('practice:prefs:v1', JSON.stringify({ [id as string]: saved })),
		[songId, prefs] as const
	);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 15_000 });
	await page.getByRole('heading', { name: title }).click();
}

const boardOf = (page: Page) => page.getByRole('region', { name: 'Sections' });
const pad = (page: Page, name: string) => boardOf(page).getByRole('button', { name, exact: true });

test.describe('Section board', () => {
	test('a pad loops its section at its speed, and Clean marks it', async ({ page, testUser }) => {
		const song = await createSong(page, testUser.id, { title: 'Board Song' });
		await addThirtySeconds(song.id);

		try {
			await openWith(page, song.id, 'Board Song', { sections: [VERSE, CHORUS] });
			const clean = page.getByRole('button', { name: 'Clean', exact: true });
			const speed = page.getByRole('slider', { name: 'Speed' });

			// One list of sections on the page, and nothing to mark until one is looped
			await expect(boardOf(page)).toHaveCount(1);
			await expect(clean).toBeDisabled();

			await pad(page, 'Chorus at 70%').click();
			await expect(pad(page, 'Chorus at 70%')).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByTestId('loop-reading')).toHaveText('0:10–0:30');
			await expect(page.getByRole('button', { name: 'Loop', exact: true })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(speed).toHaveAttribute('aria-valuetext', '70%');
			await expect(page.getByTestId('board-section')).toHaveText('Chorus');

			// Clean marks that speed, and the slower ones are behind you
			await clean.click();
			await expect(pad(page, 'Chorus at 70%, clean today')).toBeVisible();
			await expect(pad(page, 'Chorus at 50%, clean at a faster speed')).toBeVisible();
			await expect(pad(page, 'Chorus at 75%')).toBeVisible();
			await expect(pad(page, 'Verse at 50%')).toBeVisible();

			// By key too, and one marked by mistake comes off
			await pad(page, 'Chorus at 80%').click();
			await page.keyboard.press('c');
			await expect(pad(page, 'Chorus at 80%, clean today')).toBeVisible();
			await page.getByRole('button', { name: 'Take it off' }).click();
			await expect(pad(page, 'Chorus at 80%')).toBeVisible();
			await expect(pad(page, 'Chorus at 70%, clean today')).toBeVisible();

			// With no loop armed, C says what it needs instead of guessing
			await page.keyboard.press('l');
			await expect(clean).toBeDisabled();
			await page.keyboard.press('c');
			await expect(page.getByText('Loop a section first, then mark it clean.')).toBeVisible();

			await page.reload();
			await expect(pad(page, 'Chorus at 70%, clean today')).toBeVisible({ timeout: 15_000 });
		} finally {
			await cleanupSongAudio(song.id);
			await safeDelete('songs', song.id);
		}
	});

	test('marks belong to the music, so splitting, joining and undo keep them honest', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Honest Song' });
		await addThirtySeconds(song.id);

		try {
			const lately = Date.now() - 6 * DAY;
			await openWith(page, song.id, 'Honest Song', {
				sections: [VERSE, CHORUS],
				clean: [{ start: 10, end: 30, speed: 0.8, at: lately }],
				drilled: [{ start: 10, end: 30, at: lately }]
			});
			const seek = page.getByRole('slider', { name: 'Seek' });
			await expect(pad(page, 'Chorus at 80%, clean 6 days ago')).toBeVisible();
			await expect(boardOf(page).getByText('Last looped: 6 days ago')).toBeVisible();
			await expect(boardOf(page).getByText('Last looped: Never')).toBeVisible();

			// Split a clean section: both halves were played clean
			for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
			await expect(seek).toHaveAttribute('aria-valuenow', '20');
			await page.keyboard.press('s');
			await expect(pad(page, 'Section 3 at 80%, clean 6 days ago')).toBeVisible();
			await expect(pad(page, 'Chorus at 80%, clean 6 days ago')).toBeVisible();
			await page.keyboard.press('ControlOrMeta+z');
			await expect(pad(page, 'Chorus at 80%, clean 6 days ago')).toBeVisible();

			// Join it to one that isn't, and the pair isn't clean. Undo, and it is again.
			await page.getByRole('button', { name: 'Edit Verse' }).click();
			await page.getByRole('button', { name: 'Join with next' }).click();
			await expect(pad(page, 'Verse at 80%')).toBeVisible();
			await expect(pad(page, 'Chorus at 80%, clean 6 days ago')).toHaveCount(0);
			await page.getByRole('button', { name: /^Undo join/ }).click();
			await expect(pad(page, 'Chorus at 80%, clean 6 days ago')).toBeVisible();
		} finally {
			await cleanupSongAudio(song.id);
			await safeDelete('songs', song.id);
		}
	});

	test("a section's note shows large while it's the one playing", async ({ page, testUser }) => {
		const song = await createSong(page, testUser.id, { title: 'Noted Song' });
		await addThirtySeconds(song.id);

		try {
			await openWith(page, song.id, 'Noted Song', { sections: [VERSE, CHORUS] });
			const reading = page.getByTestId('board-note');
			const heading = page.getByRole('heading', { name: 'Noted Song' });

			await boardOf(page).getByRole('button', { name: 'Edit Chorus' }).click();
			await page.getByLabel('Section note').fill('Pickup on the and of 4');
			// Opening another row keeps what was typed in this one
			await boardOf(page).getByRole('button', { name: 'Edit Verse' }).click();
			await page.getByLabel('Section note').fill('Palm mute');
			await page.keyboard.press('Enter');
			await heading.click();

			// It follows the playhead
			await expect(reading).toHaveText('Palm mute');
			await page.keyboard.press('ArrowRight');
			await page.keyboard.press('ArrowRight');
			await expect(reading).toHaveText('Pickup on the and of 4');

			// A note is part of the map, so undo covers it
			await page.keyboard.press('ControlOrMeta+z');
			await page.keyboard.press('ArrowLeft');
			await expect(reading).toHaveText('');
			await page.keyboard.press('ControlOrMeta+Shift+z');
			await expect(reading).toHaveText('Palm mute');
		} finally {
			await cleanupSongAudio(song.id);
			await safeDelete('songs', song.id);
		}
	});

	test('it comes with the big waveform, and the list is back with the chart', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Charted Song' });
		await addThirtySeconds(song.id);
		await createSongFile(song.id, { label: 'Chords' });

		try {
			await openWith(page, song.id, 'Charted Song', {
				sections: [{ ...VERSE, note: 'Palm mute' }, CHORUS]
			});
			const list = boardOf(page);
			await expect(list.getByRole('button', { name: 'Loop Verse' })).toBeVisible();
			await expect(list.getByText('Palm mute')).toBeVisible();
			await expect(pad(page, 'Verse at 50%')).toHaveCount(0);

			// C still works from the keyboard or a pedal, and says so
			await page.keyboard.press('1');
			await page.keyboard.press('c');
			await expect(page.getByText('Verse is clean at 100%.')).toBeVisible();

			await page.getByRole('button', { name: 'Big waveform' }).click();
			await expect(list).toHaveCount(1);
			await expect(pad(page, 'Verse at 100%, clean today')).toBeVisible();

			// A phone keeps the list, in Controls
			await page.setViewportSize({ width: 390, height: 844 });
			await expect(pad(page, 'Verse at 100%, clean today')).toHaveCount(0);
			await page.getByRole('button', { name: 'Controls', exact: true }).click();
			await expect(list.getByRole('button', { name: 'Loop Verse' })).toBeVisible();
		} finally {
			await cleanupSongAudio(song.id);
			await cleanupSongFiles(song.id);
			await safeDelete('songs', song.id);
		}
	});
});
