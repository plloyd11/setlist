/**
 * Ideas (/ideas): record a take, keep it in the browser, send it to a band's Demos.
 *
 * Chromium's fake capture device stands in for the microphone and for the rig's
 * interface, as in the rig specs. What a take sounds like is never asserted (suite
 * philosophy): these drive the recorder, the live waveform it draws, the takes kept
 * in IndexedDB, the selection and the crop, the send to a band (the real Demos upload, against real storage), and the Record unit
 * at the foot of the Rig page.
 *
 * A take is only kept if something was heard, so each recording runs long enough to
 * catch the fake device's beep.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createBand, createTrackData } from './helpers/factories';
import { cleanupRigIrs, cleanupTrackAudio, safeDelete } from './helpers/cleanup';

test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	}
});

function recorderPanel(page: Page) {
	return page.getByRole('region', { name: 'Recorder' });
}

/** Record until the clock has passed two seconds, then stop */
async function recordTake(scope: ReturnType<typeof recorderPanel>) {
	await scope.getByRole('button', { name: 'Record', exact: true }).click();
	const stop = scope.getByRole('button', { name: 'Stop recording' });
	await expect(stop).toBeVisible();
	await expect(scope.getByTestId('take-clock')).toHaveText('0:02', { timeout: 10_000 });
	await stop.click();
	await expect(scope.getByRole('button', { name: 'Record', exact: true })).toBeEnabled();
}

test.describe('Ideas', () => {
	test('records from the microphone, and keeps the take until it is removed', async ({ page }) => {
		await page.goto('/ideas');
		const panel = recorderPanel(page);

		// The rig is off, so the microphone is what there is to record
		await expect(panel.getByRole('button', { name: 'Mic' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByText('Nothing recorded on this device yet.')).toBeVisible();

		// The take draws itself as it's played, in a lane where it will land in the list
		await panel.getByRole('button', { name: 'Record', exact: true }).click();
		const lane = page.getByTestId('recording-lane');
		await expect(lane).toContainText('Idea 1');
		await expect(page.getByText('Nothing recorded on this device yet.')).toHaveCount(0);
		const wave = lane.getByTestId('live-waveform');
		const slices = async () => Number((await wave.getAttribute('data-slices')) ?? 0);
		await expect.poll(slices, { timeout: 10_000 }).toBeGreaterThan(10);
		const drawn = await slices();
		await expect.poll(slices).toBeGreaterThan(drawn);
		await expect(panel.getByTestId('take-clock')).toHaveText('0:02', { timeout: 10_000 });
		await panel.getByRole('button', { name: 'Stop recording' }).click();
		// The take takes the lane's place
		await expect(page.getByTestId('take')).toHaveCount(1);
		await expect(lane).toHaveCount(0);

		// The take is named, listed, and opened to be heard back
		const take = page.getByTestId('take');
		await expect(take.getByText('Idea 1', { exact: true })).toBeVisible();
		await expect(take.getByRole('button', { name: 'Close Idea 1' })).toBeVisible();
		await expect(take.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });

		// How loud takes play here is one setting for them all
		const volume = take.getByRole('slider', { name: 'Volume' });
		await expect(volume).toHaveAttribute('aria-valuetext', '100%');
		await volume.focus();
		await page.keyboard.press('ArrowDown');
		await expect(volume).toHaveAttribute('aria-valuetext', '95%');

		// A second take takes the next name, and goes to the top
		await recordTake(panel);
		await expect(take).toHaveCount(2);
		await expect(take.first().getByText('Idea 2', { exact: true })).toBeVisible();
		await expect(take.first().getByRole('slider', { name: 'Volume' })).toHaveAttribute(
			'aria-valuetext',
			'95%'
		);

		// It's in the browser, not in the page: a reload finds both
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(take).toHaveCount(2);

		// Renamed in place
		await page.getByRole('button', { name: 'Rename Idea 2' }).click();
		const name = page.getByLabel('Name for Idea 2');
		await name.fill('Verse riff');
		await name.press('Enter');
		await expect(take.first().getByText('Verse riff', { exact: true })).toBeVisible();
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(take.first().getByText('Verse riff', { exact: true })).toBeVisible();

		// Removing asks first, since an unsent take is the only copy
		await page.getByRole('button', { name: 'Remove Verse riff' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('this is the only copy');
		await dialog.getByRole('button', { name: 'Remove' }).click();
		await expect(take).toHaveCount(1);
		await expect(take.getByText('Verse riff')).toHaveCount(0);

		// The next take doesn't reuse a name that's still there
		await recordTake(panel);
		await expect(take.first().getByText('Idea 2', { exact: true })).toBeVisible();
	});

	test("is in the rail, and has the rig's place in a phone's nav", async ({ page }) => {
		await page.goto('/dashboard');
		const rail = page.getByRole('navigation', { name: 'Main' });
		await expect(rail.getByRole('link', { name: 'Rig' })).toBeVisible();
		await rail.getByRole('link', { name: 'Ideas' }).click();
		await expect(page).toHaveURL(/\/ideas$/);
		await expect(rail.getByRole('link', { name: 'Ideas' })).toHaveAttribute('aria-current', 'page');

		// A phone has room for seven: Ideas is one of them and the Rig isn't
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(rail).toBeHidden();
		const bottom = page.locator('nav').filter({ has: page.getByRole('link', { name: 'Home' }) });
		await expect(bottom.getByRole('link')).toHaveCount(7);
		await expect(bottom.getByRole('link', { name: 'Ideas' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await expect(bottom.getByRole('link', { name: 'Rig' })).toHaveCount(0);

		// The Rig is still a link away from here
		await recorderPanel(page).getByRole('button', { name: 'Rig', exact: true }).click();
		await recorderPanel(page).getByRole('link', { name: 'Turn it on' }).click();
		await expect(page).toHaveURL(/\/rig$/);
	});

	test('crops a take, and sends it to a band as a new demo', async ({ page, testUser }) => {
		const band = await createBand(page, testUser.id);
		try {
			// From the band's Demos, so Ideas knows where the take is headed
			await page.goto(`/bands/${band.id}/demos`);
			await page.getByRole('link', { name: 'Record an idea' }).click();
			await expect(page).toHaveURL(new RegExp(`/ideas\\?band=${band.id}`));
			await page.waitForLoadState('networkidle');
			await expect(page.getByRole('link', { name: `Back to ${band.name}'s demos` })).toBeVisible();

			await recordTake(recorderPanel(page));
			const take = page.getByTestId('take');
			await expect(take.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });

			// Nothing's selected until a part is chosen: from the middle to the end here
			const trim = take.getByTestId('take-trim');
			const length = take.getByTestId('take-length');
			const recorded = await length.textContent();
			await expect(trim).toContainText('Drag across the waveform');
			await expect(take.getByRole('button', { name: 'Crop', exact: true })).toHaveCount(0);
			await take.getByRole('slider', { name: 'Seek' }).click();
			await take.getByRole('button', { name: 'Start here' }).click();
			await expect(trim).toHaveText(/Selected 0:0[1-2] to 0:0[2-3]/);

			// The selection belongs to the take, so it's still there after a reload
			await page.reload();
			await page.waitForLoadState('networkidle');
			await take.getByRole('button', { name: 'Open Idea 1' }).click();
			await expect(trim).toHaveText(/Selected 0:0[1-2] to 0:0[2-3]/);
			await take.getByRole('button', { name: 'Clear', exact: true }).click();
			await expect(trim).toContainText('Drag across the waveform');

			// The first third, heard on a loop, then cropped to
			await expect(take.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });
			const seek = take.getByRole('slider', { name: 'Seek' });
			const box = await seek.boundingBox();
			await seek.click({ position: { x: (box?.width ?? 300) * 0.3, y: (box?.height ?? 80) / 2 } });
			await take.getByRole('button', { name: 'End here' }).click();
			await expect(trim).toHaveText(/Selected 0:00 to 0:01/);
			const loop = take.getByRole('button', { name: 'Loop it' });
			await loop.click();
			await expect(loop).toHaveAttribute('aria-pressed', 'true');
			await take.getByRole('button', { name: 'Crop', exact: true }).click();
			await expect(trim).toHaveText(/Cropped to 0:01\./);
			await expect(length).toHaveText('0:01');

			// Undo puts back what was cut, and the selection with it
			await take.getByRole('button', { name: 'Undo crop' }).click();
			await expect(length).toHaveText(recorded ?? '');
			await expect(trim).toHaveText(/Selected 0:00 to 0:01/);
			await expect(take.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });
			await take.getByRole('button', { name: 'Crop', exact: true }).click();
			await expect(length).toHaveText('0:01');

			// The crop is the take now: a reload finds it cropped, with no going back
			await page.reload();
			await page.waitForLoadState('networkidle');
			await expect(length).toHaveText('0:01');
			await take.getByRole('button', { name: 'Open Idea 1' }).click();
			await expect(trim).toContainText('Drag across the waveform');
			await expect(take.getByRole('button', { name: 'Undo crop' })).toHaveCount(0);

			// Sent through the Demos upload: compressed, stored, and recorded as a demo
			await take.getByRole('button', { name: 'Send to a band' }).click();
			const title = take.getByLabel('Demo title');
			await expect(title).toHaveValue('Idea 1');
			await expect(take.getByText('as an MP3 of all 0:01')).toBeVisible();
			await title.fill('Bridge idea');
			await take.getByRole('button', { name: `Send to ${band.name}` }).click();

			const sent = take.getByRole('link', { name: band.name });
			await expect(sent).toBeVisible({ timeout: 20_000 });
			await expect(page.getByText(`Sent to ${band.name}`).first()).toBeVisible();

			// The link goes to the demo, which plays like any other
			await sent.click();
			await expect(page).toHaveURL(new RegExp(`/bands/${band.id}/demos/.+`));
			await expect(page.getByRole('heading', { name: 'Bridge idea' })).toBeVisible();
			await expect(page.getByText(/uploaded by/)).toContainText('v1');
			await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });
		} finally {
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Riffs from a take', () => {
	test("records a riff on a demo's page, and sends a take onto a demo from Ideas", async ({
		page,
		testUser
	}) => {
		const band = await createBand(page, testUser.id);
		const track = await createTrackData(band.id, testUser.id);
		try {
			// Recorded right on the demo: kept, opened to crop and name, then added
			await page.goto(`/bands/${band.id}/demos/${track.id}`);
			await page.getByRole('button', { name: '+ Riff' }).click();
			const adding = page.getByRole('region', { name: 'Add a riff' });
			await recordTake(adding.getByRole('region', { name: 'Recorder' }));
			const riffTake = adding.getByTestId('riff-take');
			await expect(riffTake).toContainText('Idea 1');
			await expect(riffTake.getByRole('button', { name: 'Play' })).toBeEnabled({
				timeout: 10_000
			});
			await riffTake.getByRole('button', { name: `Add to ${track.title}` }).click();
			const riffName = riffTake.getByLabel('Riff name');
			await expect(riffName).toHaveValue('Idea 1');
			await riffName.fill('Intro idea');
			await riffTake.getByRole('button', { name: `Add to ${track.title}` }).click();

			await expect(page).toHaveURL(/riff=/, { timeout: 20_000 });
			await expect(page.getByTestId('on-air')).toContainText('Intro idea');
			const deck = page.getByRole('region', { name: 'Riffs' });
			await expect(deck.getByTestId('deck-card')).toHaveCount(2);

			// Ideas, opened from the demo, sends a take to its deck. The take recorded on the
			// demo's page is here too, marked as a riff on it.
			await page.goto(`/ideas?band=${band.id}&demo=${track.id}`);
			await expect(page.getByRole('link', { name: `Back to ${track.title}` })).toBeVisible();
			await expect(page.getByTestId('take').first()).toContainText(`Riff on ${track.title}`);

			await recordTake(recorderPanel(page));
			const fresh = page.getByTestId('take').first();
			await expect(fresh.getByText('Idea 2', { exact: true })).toBeVisible();
			await expect(fresh.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 10_000 });
			await fresh.getByRole('button', { name: 'Send to a band' }).click();
			await expect(fresh.getByRole('button', { name: 'Riff on a demo' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(fresh.getByLabel('Demo', { exact: true })).toHaveValue(track.id);
			await fresh.getByRole('button', { name: `Add to ${track.title}` }).click();

			const sent = fresh.getByRole('link', { name: track.title });
			await expect(sent).toBeVisible({ timeout: 20_000 });
			await expect(page.getByText(`Added to ${track.title}'s riffs`)).toBeVisible();
			await sent.click();
			await expect(page).toHaveURL(/riff=/);
			await expect(page.getByTestId('on-air')).toContainText('Idea 2');
			await expect(deck.getByTestId('deck-card')).toHaveCount(3);
		} finally {
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});
});

test.describe('Recording the rig', () => {
	test.beforeEach(({ testUser }) => cleanupRigIrs(testUser.id));
	test.afterEach(({ testUser }) => cleanupRigIrs(testUser.id));

	test('records what the rig plays, and keeps the take when the rig goes off', async ({ page }) => {
		await page.goto('/rig');
		const board = page.getByRole('region', { name: 'Rig', exact: true });
		const input = board.getByRole('combobox', { name: 'Input', exact: true });
		await expect(input).toBeVisible();
		const deviceId = await input.locator('option:not([disabled])').first().getAttribute('value');
		expect(deviceId).toBeTruthy();
		await input.selectOption(deviceId!);

		// Nothing to record until the rig is on
		const unit = board.getByRole('group', { name: 'Record', exact: true });
		const record = unit.getByRole('button', { name: 'Record', exact: true });
		const note = unit.getByTestId('rig-take');
		await expect(record).toBeDisabled();
		await expect(note).toContainText('Turn Monitor on');

		const monitor = board.getByRole('button', { name: 'Monitor' });
		await monitor.click();
		await expect(monitor).toHaveAttribute('aria-pressed', 'true');
		await expect(record).toBeEnabled();

		await record.click();
		await expect(unit.getByTestId('take-clock')).toHaveText('0:02', { timeout: 10_000 });
		await unit.getByRole('button', { name: 'Stop recording' }).click();
		await expect(note).toContainText('Kept as Idea 1.');

		// Turning the rig off mid-take ends the take with what it has
		await record.click();
		await expect(unit.getByTestId('take-clock')).toHaveText('0:02', { timeout: 10_000 });
		await monitor.click();
		await expect(monitor).toHaveAttribute('aria-pressed', 'false');
		await expect(note).toContainText('Kept as Idea 2.');

		// Both are in Ideas, marked as off the rig, with the last one open
		await note.getByRole('link', { name: 'Open Ideas' }).click();
		await expect(page).toHaveURL(/\/ideas$/);
		const take = page.getByTestId('take');
		await expect(take).toHaveCount(2);
		await expect(take.first()).toContainText('Idea 2');
		await expect(take.first()).toContainText('Rig, Real amp');
		await expect(take.first().getByRole('button', { name: 'Play' })).toBeEnabled({
			timeout: 10_000
		});
	});
});
