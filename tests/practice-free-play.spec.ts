import { test, expect } from './fixtures';
import { safeDelete } from './helpers/cleanup';
import { createSong } from './helpers/factories';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

async function loggedAs(label: string) {
	const { data } = await adminClient
		.from('practice_session_items')
		.select('kind, practice_seconds, song_id, skill_id, session_id, practice_sessions(started_at)')
		.eq('label', label);
	return data ?? [];
}

/** The items' sessions go with them: nothing else is in a free play session */
async function forget(label: string) {
	const ids = (await loggedAs(label)).map((item) => item.session_id);
	if (ids.length > 0) await adminClient.from('practice_sessions').delete().in('id', ids);
}

const dayKey = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

test.describe('Free play', () => {
	test('times practice away from the screen, and logs the minutes as corrected', async ({
		page,
		testUser
	}) => {
		const label = `Amp Riffs ${Date.now()}`;
		const key = `practice:free-play:v1:${testUser.id}`;
		try {
			await page.goto('/practice');
			const panel = page.getByRole('region', { name: 'Free play' });
			await panel.getByRole('button', { name: 'Start timer' }).click();
			await expect(panel.getByRole('button', { name: 'Stop timer' })).toBeVisible();

			// It's a start time, not a count of ticks: 25 minutes with the tab closed still count
			await page.evaluate((storeKey) => {
				const timer = JSON.parse(localStorage.getItem(storeKey)!);
				timer.startedAt -= 25 * 60 * 1000;
				localStorage.setItem(storeKey, JSON.stringify(timer));
			}, key);
			await page.reload();
			await expect(panel.getByTestId('free-play-clock')).toHaveText(/25:0\d/);

			// Stopped by mistake: it carries on from the same start
			await panel.getByRole('button', { name: 'Stop timer' }).click();
			await panel.getByRole('button', { name: 'Keep timing' }).click();
			await panel.getByRole('button', { name: 'Stop timer' }).click();

			// What it timed is an offer, and the musician has the last word
			await expect(panel.getByLabel('Minutes')).toHaveValue('25');
			await panel.getByLabel('What you worked on').fill(label);
			await panel.getByLabel('Minutes').fill('20');
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByText('Logged 20m.')).toBeVisible();
			await expect(panel.getByRole('button', { name: 'Start timer' })).toBeVisible();

			const items = await loggedAs(label);
			expect(items).toHaveLength(1);
			expect(items[0]).toMatchObject({ kind: 'song', practice_seconds: 1200, song_id: null });
			expect(await page.evaluate((storeKey) => localStorage.getItem(storeKey), key)).toBeNull();

			// From there it's a session like any other
			await panel.getByRole('link', { name: 'Change it in the Log' }).click();
			await expect(page.getByRole('region', { name: 'Sessions' }).getByText(label)).toBeVisible();
		} finally {
			await forget(label);
		}
	});

	test('adds time by hand, on the day it was played', async ({ page }) => {
		const label = `Sofa Acoustic ${Date.now()}`;
		const yesterday = new Date();
		yesterday.setDate(yesterday.getDate() - 1);
		try {
			await page.goto('/practice');
			const panel = page.getByRole('region', { name: 'Free play' });
			await panel.getByRole('button', { name: 'Add time' }).click();
			await panel.getByLabel('What you worked on').fill(label);

			// Under a minute is never logged, here as anywhere
			await panel.getByLabel('Minutes').fill('0');
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByRole('alert')).toContainText('1 or more');
			expect(await loggedAs(label)).toEqual([]);

			await panel.getByLabel('Minutes').fill('45');
			await panel.getByLabel('Day').fill(dayKey(yesterday));
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByText('Logged 45m.')).toBeVisible();

			const items = await loggedAs(label);
			expect(items).toHaveLength(1);
			expect(items[0].practice_seconds).toBe(45 * 60);
			const session = items[0].practice_sessions as unknown as { started_at: string };
			expect(dayKey(new Date(session.started_at))).toBe(dayKey(yesterday));
		} finally {
			await forget(label);
		}
	});

	test('an @ links the time to a song or a technique', async ({ page, testUser }) => {
		const stamp = Date.now();
		const songTitle = `Cosmic Spiral ${stamp}`;
		const skillTitle = `Sweep Picking ${stamp}`;
		const song = await createSong(page, testUser.id, { title: songTitle });
		const { data: skill } = await adminClient
			.from('skills')
			.insert({ user_id: testUser.id, title: skillTitle })
			.select()
			.single();
		try {
			await page.goto('/practice');
			const panel = page.getByRole('region', { name: 'Free play' });
			await panel.getByRole('button', { name: 'Add time' }).click();
			const name = panel.getByLabel('What you worked on');

			// Without an @ it's only a name, and the list stays away
			await name.fill(`cosmic spiral ${stamp}`);
			await expect(panel.getByRole('listbox')).toHaveCount(0);

			// The @ can follow whatever was already there, and Enter takes the first match
			await name.fill(`Free play @cosmic spiral ${stamp}`);
			await expect(panel.getByRole('option', { name: songTitle })).toBeVisible();
			await name.press('Enter');
			await expect(panel.getByTestId('free-play-link')).toHaveText(
				new RegExp(`Song\\s*${songTitle}`)
			);

			// Changing your mind gives the field back
			await panel.getByRole('button', { name: 'Remove link' }).click();
			await expect(name).toBeFocused();
			await name.fill(`@${stamp}`);
			await expect(panel.getByRole('option')).toHaveCount(2);
			await panel.getByRole('option', { name: songTitle }).click();

			await panel.getByLabel('Minutes').fill('30');
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByText(`Logged 30m on ${songTitle}.`)).toBeVisible();
			expect(await loggedAs(songTitle)).toMatchObject([
				{ kind: 'song', song_id: song.id, practice_seconds: 1800 }
			]);

			// A technique goes the same way, and the log counts it as technique time
			await panel.getByRole('button', { name: 'Add time' }).click();
			await name.fill('@sweep');
			await name.press('ArrowDown');
			await name.press('ArrowUp');
			await panel.getByRole('option', { name: skillTitle }).click();
			await expect(panel.getByTestId('free-play-link')).toContainText('Technique');
			await panel.getByLabel('Minutes').fill('15');
			await panel.getByRole('button', { name: 'Log it' }).click();
			await expect(panel.getByText(`Logged 15m on ${skillTitle}.`)).toBeVisible();
			expect(await loggedAs(skillTitle)).toMatchObject([
				{ kind: 'skill', skill_id: skill!.id, practice_seconds: 900 }
			]);

			// In the log each is a way back to the thing itself
			await page.goto('/practice/log');
			const sessions = page.getByRole('region', { name: 'Sessions' });
			await expect(sessions.getByRole('link', { name: songTitle })).toHaveAttribute(
				'href',
				`/songs/${song.id}/practice?from=/practice/log`
			);
			await expect(sessions.getByRole('link', { name: skillTitle })).toHaveAttribute(
				'href',
				`/practice/techniques/${skill!.id}`
			);
		} finally {
			await forget(songTitle);
			await forget(skillTitle);
			await safeDelete('songs', song.id);
			if (skill) await safeDelete('skills', skill.id);
		}
	});

	test("the log's Edit renames an entry, or links it after the fact", async ({ browser }) => {
		// Their own account, so the log holds this one session
		const user = await createSecondUser(browser);
		const { page } = user;
		try {
			const song = await createSong(page, user.user.id, { title: 'Anti Cosmic Spiral' });
			const at = new Date().toISOString();
			const { data: session } = await adminClient
				.from('practice_sessions')
				.insert({ user_id: user.user.id, started_at: at, last_active_at: at })
				.select()
				.single();
			await adminClient.from('practice_session_items').insert({
				session_id: session!.id,
				kind: 'song',
				label: 'Free play',
				practice_seconds: 45 * 60
			});
			const saved = async () => {
				const { data } = await adminClient
					.from('practice_session_items')
					.select('label, kind, song_id, practice_seconds')
					.eq('session_id', session!.id)
					.single();
				return data;
			};

			await page.goto('/practice/log');
			const sessions = page.getByRole('region', { name: 'Sessions' });

			// A name is all it has, so the name can be put right, along with the time
			await sessions.getByRole('button', { name: /^Edit session on/ }).click();
			await sessions.getByLabel('Name of Free play').fill('Riffs in drop C');
			await sessions.getByLabel('Minutes on Free play').fill('40');
			await sessions.getByRole('button', { name: 'Save' }).click();
			await expect(sessions.getByText('Riffs in drop C')).toBeVisible();
			expect(await saved()).toEqual({
				label: 'Riffs in drop C',
				kind: 'song',
				song_id: null,
				practice_seconds: 2400
			});

			// An empty name is refused, and nothing changes
			await sessions.getByRole('button', { name: /^Edit session on/ }).click();
			await sessions.getByLabel('Name of Riffs in drop C').fill('  ');
			await sessions.getByRole('button', { name: 'Save' }).click();
			await expect(sessions.getByRole('alert')).toContainText('Give it a name');
			expect((await saved())?.label).toBe('Riffs in drop C');

			// An @ ties it to the song, and it takes the song's title
			// Link turns the field into a search and leaves the name alone until something's picked
			await sessions.getByRole('button', { name: 'Cancel' }).click();
			await sessions
				.getByRole('button', { name: 'Link Riffs in drop C to a song or technique' })
				.click();
			const name = sessions.getByLabel('Name of Riffs in drop C');
			await expect(name).toBeFocused();
			await expect(name).toHaveValue('');
			await expect(sessions.getByRole('option', { name: 'Anti Cosmic Spiral' })).toBeVisible();
			await name.press('Escape');
			await expect(name).toHaveValue('Riffs in drop C');
			await sessions.getByRole('button', { name: 'Link to a song or technique' }).click();
			await name.fill('anti');
			await sessions.getByRole('option', { name: 'Anti Cosmic Spiral' }).click();
			await sessions.getByRole('button', { name: 'Save' }).click();
			await expect(sessions.getByRole('link', { name: 'Anti Cosmic Spiral' })).toHaveAttribute(
				'href',
				`/songs/${song.id}/practice?from=/practice/log`
			);
			expect(await saved()).toEqual({
				label: 'Anti Cosmic Spiral',
				kind: 'song',
				song_id: song.id,
				practice_seconds: 2400
			});

			// Linked, its name is the song's: only the time is left to edit
			await sessions.getByRole('button', { name: /^Edit session on/ }).click();
			await expect(sessions.getByLabel('Minutes on Anti Cosmic Spiral')).toBeVisible();
			await expect(sessions.getByRole('combobox')).toHaveCount(0);
		} finally {
			await user.cleanup();
		}
	});

	test('a timer shows on every other page, and leads back to Today to log it', async ({
		page,
		testUser
	}) => {
		const key = `practice:free-play:v1:${testUser.id}`;
		const song = await createSong(page, testUser.id, { title: 'Free Play Chip Song' });
		try {
			await page.goto('/practice');
			const panel = page.getByRole('region', { name: 'Free play' });
			const chip = page.getByTestId('free-play-indicator');
			await panel.getByRole('button', { name: 'Start timer' }).click();
			// Its own panel says it all here
			await expect(chip).toHaveCount(0);

			// Elsewhere it's in sight, counting from when it started
			await page
				.getByRole('navigation', { name: 'Main' })
				.getByRole('link', { name: 'Songs' })
				.click();
			await expect(page).toHaveURL(/\/songs$/);
			await expect(chip).toHaveText(/Free play\s*0:0\d/);
			await page.evaluate((storeKey) => {
				const timer = JSON.parse(localStorage.getItem(storeKey)!);
				timer.startedAt -= 12 * 60 * 1000;
				localStorage.setItem(storeKey, JSON.stringify(timer));
			}, key);
			await page.reload();
			await expect(chip).toHaveText(/Free play\s*12:0\d/);

			// A shed screen fits the window, so it goes in the header by the practice clock
			await page.goto(`/songs/${song.id}/practice`);
			await expect(chip).toHaveText(/12:0\d\s*Free play/);
			await expect(page.getByTestId('practice-clock')).toBeVisible();

			// Stopped, it waits to be logged, and the way back opens the form
			await page.goto('/practice');
			await panel.getByRole('button', { name: 'Stop timer' }).click();
			await page.goto('/songs');
			await expect(chip).toContainText('Log it');
			await chip.click();
			await expect(page).toHaveURL(/\/practice#free-play$/);
			await expect(panel.getByLabel('Minutes')).toHaveValue('12');
			await expect(chip).toHaveCount(0);
			await panel.getByRole('button', { name: 'Discard' }).click();
		} finally {
			await safeDelete('songs', song.id);
		}
	});

	test('cancelling or discarding logs nothing', async ({ page, testUser }) => {
		await page.goto('/practice');
		const panel = page.getByRole('region', { name: 'Free play' });

		await panel.getByRole('button', { name: 'Add time' }).click();
		await panel.getByRole('button', { name: 'Cancel' }).click();
		await expect(panel.getByRole('button', { name: 'Start timer' })).toBeVisible();

		await panel.getByRole('button', { name: 'Start timer' }).click();
		await panel.getByRole('button', { name: 'Stop timer' }).click();
		await panel.getByRole('button', { name: 'Discard' }).click();
		await expect(panel.getByRole('button', { name: 'Start timer' })).toBeVisible();
		expect(
			await page.evaluate(
				(storeKey) => localStorage.getItem(storeKey),
				`practice:free-play:v1:${testUser.id}`
			)
		).toBeNull();
	});
});
