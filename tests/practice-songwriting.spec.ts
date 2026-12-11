/**
 * Songwriting as practice time: added by hand on the Log, marked in free play, and
 * counted by the clock on Ideas. The Log's Add time also takes the other three types.
 *
 * REQUIRES migration 20261210190000_practice_songwriting.sql.
 */
import { test, expect } from './fixtures';
import { safeDelete } from './helpers/cleanup';
import { createSong } from './helpers/factories';
import { adminClient } from './helpers/supabase-admin';

test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	}
});

async function loggedAs(label: string) {
	const { data } = await adminClient
		.from('practice_session_items')
		.select('kind, practice_seconds, song_id, skill_id, exercise_id, session_id')
		.eq('label', label);
	return data ?? [];
}

/** The items' sessions go with them: nothing else is in a session added by hand */
async function forget(...labels: string[]) {
	for (const label of labels) {
		const ids = (await loggedAs(label)).map((item) => item.session_id);
		if (ids.length > 0) await adminClient.from('practice_sessions').delete().in('id', ids);
	}
}

test.describe('Songwriting', () => {
	test('the log takes time by hand, songwriting included', async ({ page, testUser }) => {
		const stamp = Date.now();
		const lyrics = `Verse lyrics ${stamp}`;
		const scales = `Scales in the kitchen ${stamp}`;
		const song = await createSong(page, testUser.id, { title: `Written Song ${stamp}` });
		try {
			// A new account starts on the empty state, and Add time is there too
			await page.goto('/practice/log');
			await expect(page.getByText('Nothing logged yet')).toBeVisible();
			await page.getByRole('button', { name: 'Add time' }).click();
			const sessions = page.getByRole('region', { name: 'Sessions' });
			const form = page.getByRole('form', { name: 'Add time' });

			// Writing, under a name
			await form.getByRole('button', { name: 'Songwriting' }).click();
			await expect(form.getByRole('button', { name: 'Songwriting' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await form.getByLabel('What you wrote').fill(lyrics);
			await form.getByLabel('Minutes').fill('25');
			await form.getByRole('button', { name: 'Log it' }).click();
			// The line outlasts the empty state, which the board has now replaced
			await expect(sessions.getByText(`Logged 25m, ${lyrics}, today.`)).toBeVisible();
			expect(await loggedAs(lyrics)).toMatchObject([
				{ kind: 'songwriting', song_id: null, practice_seconds: 1500 }
			]);

			// It's its own type on the board, and its own row in the sessions
			const board = page.getByRole('button', { name: /^Songwriting/ });
			await expect(board).toContainText('25m');
			await expect(sessions.getByText(lyrics, { exact: true })).toBeVisible();

			// Writing can name the song being written, and is still writing
			await sessions.getByRole('button', { name: 'Add time' }).click();
			await form.getByRole('button', { name: 'Songwriting' }).click();
			await form.getByRole('button', { name: 'Link to a song' }).click();
			await form.getByRole('combobox').fill('Written Song');
			await form.getByRole('option', { name: song.title }).click();
			await form.getByLabel('Minutes').fill('10');
			await form.getByRole('button', { name: 'Log it' }).click();
			await expect(page.getByText(`Logged 10m, ${song.title}, today.`)).toBeVisible();
			expect(await loggedAs(song.title)).toMatchObject([
				{ kind: 'songwriting', song_id: song.id, practice_seconds: 600 }
			]);

			// A warm-up added by hand has a name and nothing to link
			await sessions.getByRole('button', { name: 'Add time' }).click();
			await form.getByRole('button', { name: 'Warm-up' }).click();
			await expect(form.getByRole('button', { name: /^Link to/ })).toHaveCount(0);
			await form.getByLabel('What you worked on').fill(scales);
			await form.getByLabel('Minutes').fill('15');
			await form.getByRole('button', { name: 'Log it' }).click();
			await expect(page.getByText(`Logged 15m, ${scales}, today.`)).toBeVisible();
			expect(await loggedAs(scales)).toMatchObject([
				{ kind: 'exercise', exercise_id: null, practice_seconds: 900 }
			]);
			await expect(page.getByRole('button', { name: /^Warm-ups/ })).toContainText('15m');
		} finally {
			await forget(lyrics, scales, song.title);
			await safeDelete('songs', song.id);
		}
	});

	test('free play can be marked as songwriting', async ({ page }) => {
		const label = `Chorus rewrite ${Date.now()}`;
		try {
			await page.goto('/practice');
			const panel = page.getByRole('region', { name: 'Free play' });
			await panel.getByRole('button', { name: 'Add time' }).click();
			const name = panel.getByLabel('What you worked on');
			await expect(name).toHaveValue('Free play');

			// The default name follows the switch, so writing doesn't log as "Free play"
			await panel.getByRole('button', { name: 'Songwriting' }).click();
			await expect(name).toHaveValue('Songwriting');
			await name.fill(label);
			await panel.getByLabel('Minutes').fill('20');
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByText('Logged 20m.')).toBeVisible();
			expect(await loggedAs(label)).toMatchObject([
				{ kind: 'songwriting', practice_seconds: 1200 }
			]);
		} finally {
			await forget(label);
		}
	});

	test('the clock on Ideas waits, and Record starts it', async ({ page }) => {
		await page.goto('/ideas');
		await expect(page.getByRole('button', { name: 'Start clock' })).toBeVisible();
		await expect(page.getByTestId('practice-clock')).toHaveText('0:00');

		const recorder = page.getByRole('region', { name: 'Recorder' });
		await recorder.getByRole('button', { name: 'Record', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Pause clock' })).toBeVisible();
		await expect(page.getByTestId('practice-clock')).not.toHaveText('0:00', { timeout: 5_000 });
		await recorder.getByRole('button', { name: 'Stop recording' }).click();
	});
});
