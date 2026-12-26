/**
 * The Rig page (/rig): the same engine as the practice panel, with the whole chain,
 * saved rigs and the library of models and IRs.
 *
 * As in practice-rig.spec.ts, Chromium's fake capture device stands in for an audio
 * interface, and what comes out of the speakers is never asserted: these drive the
 * board, the saved rigs, the library, the two IR slots, the sync with the account,
 * and the ways between this page and the practice screens.
 *
 * One test does read the meters, because nothing else shows they're wired up. It only
 * asks that they read while the rig is live, go dark when it's off, and fall when the
 * input gain is cut: nothing about what the fake device's level actually is.
 *
 * Whether another account can get at a synced IR is rig-irs-rls.spec.ts.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createSong } from './helpers/factories';
import { cleanupRigIrs, safeDelete } from './helpers/cleanup';
import { chooseRigInput, openSavedRigs, pickRigFile, rigFile, rigWindow } from './helpers/rig';
import { fakeTone3000, T3K } from './helpers/tone3000';

test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	}
});

const IR_FIXTURE = path.resolve('tests/fixtures/sample.wav');
const MODEL_FIXTURE = path.resolve('tests/fixtures/sample.nam');

/** Requests to the account's copy of the IRs: the table and the bucket */
function toAccount(url: URL): boolean {
	return (
		url.pathname.includes('/rest/v1/rig_irs') ||
		(url.pathname.includes('/storage/v1/') && url.pathname.includes('rig-irs'))
	);
}

const board = rigWindow;
const chooseInput = chooseRigInput;

test.describe('Rig page', () => {
	// Uploaded IRs follow the account, and a worker's tests share one: start each clean
	test.beforeEach(({ testUser }) => cleanupRigIrs(testUser.id));
	test.afterEach(({ testUser }) => cleanupRigIrs(testUser.id));

	test('runs the rig from its own page, and saves rigs that load in one tap', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Saved Rig Song' });
		try {
			await page.goto('/rig');
			await expect(
				page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Rig' })
			).toHaveAttribute('aria-current', 'page');
			const rig = board(page);
			const status = rig.getByTestId('rig-status');
			await expect(status).toHaveText('Choose an input to get going.');
			await chooseInput(page);
			await expect(status).toHaveText('Ready. Switch the rig on and play.');

			// The real amp's chain has no amp unit; its cab takes an IR
			await expect(rig.getByRole('group', { name: 'Amp', exact: true })).toHaveCount(0);
			const ir = rigFile(page, 'Cab IR');
			await rig.getByLabel('Cab IR file').setInputFiles(IR_FIXTURE);
			await expect(ir).toHaveAccessibleName('Cab IR: sample');

			// Live: the footer says so, with the readings the browser gives
			const monitor = rig.getByRole('button', { name: 'Monitor' });
			await monitor.click();
			await expect(monitor).toHaveAttribute('aria-pressed', 'true');
			await expect(status).toHaveText('Live.');
			await expect(rig.getByTestId('rig-latency')).toBeVisible();
			await expect(rig.getByTestId('rig-rate')).toHaveText(/^[\d.]+ kHz$/);

			// This page has the switch, so the app's "Rig on" chip stays away until it's left.
			// The chip leads back here, still live.
			const rigOn = page.getByRole('status').filter({ hasText: 'Rig on' });
			await expect(rigOn).toHaveCount(0);
			await page
				.getByRole('navigation', { name: 'Main' })
				.getByRole('link', { name: 'Songs' })
				.click();
			await expect(page).toHaveURL(/\/songs$/);
			await rigOn.getByRole('link', { name: 'Rig on' }).click();
			await expect(page).toHaveURL(/\/rig$/);
			await expect(monitor).toHaveAttribute('aria-pressed', 'true');
			await expect(rigOn).toHaveCount(0);

			// Save what's dialed in
			const saved = await openSavedRigs(page);
			const name = saved.getByLabel("Save what's dialed in");
			await name.fill('Crunch');
			await saved.getByRole('button', { name: 'Save', exact: true }).click();
			const crunch = saved.getByRole('button', { name: 'Load Crunch' });
			await expect(crunch).toHaveAttribute('aria-pressed', 'true');
			await expect(saved.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();

			// A change means it's no longer what was saved, and the same name saves over it
			const level = rig.getByRole('slider', { name: 'Level' });
			await level.focus();
			await page.keyboard.press('ArrowUp');
			await expect(level).toHaveAttribute('aria-valuetext', '31%');
			await openSavedRigs(page);
			await expect(crunch).toHaveAttribute('aria-pressed', 'false');
			await saved.getByRole('button', { name: 'Update', exact: true }).click();
			await expect(crunch).toHaveAttribute('aria-pressed', 'true');
			await expect(saved.getByRole('listitem')).toHaveCount(1);

			// A NAM rig beside it: its own amp model, gain and (no) IR
			const namMode = rig.getByRole('button', { name: 'NAM', exact: true });
			await namMode.click();
			const model = rigFile(page, 'Amp model');
			await rig.getByLabel('Amp model file').setInputFiles(MODEL_FIXTURE);
			await expect(model).toHaveAccessibleName('Amp model: sample');
			await expect(status).toHaveText('Live.', { timeout: 10_000 });
			await openSavedRigs(page);
			await expect(crunch).toHaveAttribute('aria-pressed', 'false');
			await name.fill('Direct');
			await saved.getByRole('button', { name: 'Save', exact: true }).click();
			const direct = saved.getByRole('button', { name: 'Load Direct' });
			await expect(direct).toHaveAttribute('aria-pressed', 'true');
			await expect(direct).toContainText('NAM · sample · No IR');

			// One tap back to the real amp's sound, still live
			await crunch.click();
			await expect(rig.getByRole('button', { name: 'Real amp' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(level).toHaveAttribute('aria-valuetext', '31%');
			await expect(ir).toHaveAccessibleName('Cab IR: sample');
			await expect(monitor).toHaveAttribute('aria-pressed', 'true');
			await expect(crunch).toContainText('Real amp · sample');

			// A saved rig can be renamed in place
			await saved.getByRole('button', { name: 'Rename Crunch' }).click();
			await saved.getByLabel('New name for Crunch').fill('Plexi crunch');
			await page.keyboard.press('Enter');
			await expect(saved.getByRole('button', { name: 'Load Plexi crunch' })).toBeVisible();

			// The practice panel offers the saved rigs (under All controls), and a way to
			// this page and back
			await page.goto(`/songs/${song.id}/practice`);
			const panel = page.getByRole('region', { name: 'Rig', exact: true });
			await panel.getByRole('button', { name: 'All controls' }).click();
			const preset = panel.getByRole('combobox', { name: 'Saved rig' });
			await expect(preset.locator('option:checked')).toHaveText('Plexi crunch');
			await expect(panel.getByRole('button', { name: 'Monitor' })).toHaveAttribute(
				'aria-pressed',
				'false'
			);
			await preset.selectOption({ label: 'Direct' });
			await expect(panel.getByRole('button', { name: 'NAM', exact: true })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(
				panel.getByRole('combobox', { name: 'Amp model', exact: true }).locator('option:checked')
			).toHaveText('sample');
			await panel.getByRole('link', { name: 'Open rig' }).click();
			await expect(page).toHaveURL(/\/rig\?from=/);
			await expect(rig.getByRole('button', { name: 'Saved rigs: Direct' })).toBeVisible();
			await page.getByRole('link', { name: 'Back to practice' }).click();
			await expect(page).toHaveURL(new RegExp(`/songs/${song.id}/practice$`));

			// Removing a saved rig asks first, and leaves its files in the library
			await page.goto('/rig');
			await openSavedRigs(page);
			await saved.getByRole('button', { name: 'Remove Direct' }).click();
			const dialog = page.getByRole('dialog');
			await expect(dialog).toContainText('Remove Direct?');
			await dialog.getByRole('button', { name: 'Remove' }).click();
			await openSavedRigs(page);
			await expect(saved.getByRole('listitem')).toHaveCount(1);
			await expect(
				page.getByRole('region', { name: 'NAM models' }).getByRole('listitem')
			).toHaveCount(1);
		} finally {
			await safeDelete('songs', song.id);
		}
	});

	test('the library takes a batch of files, renames them, and asks before removing', async ({
		page
	}) => {
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const irs = page.getByRole('region', { name: 'Cab IRs' });
		const ir = rigFile(page, 'Cab IR');
		const wav = readFileSync(IR_FIXTURE);

		// A batch is kept without being chosen, and what isn't a model or an IR is named
		await irs.getByLabel('Add cab IRs').setInputFiles([
			{ name: 'V30 SM57.wav', mimeType: 'audio/wav', buffer: wav },
			{ name: 'Greenback R121.wav', mimeType: 'audio/wav', buffer: wav },
			{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }
		]);
		await expect(irs.getByRole('listitem')).toHaveCount(2);
		await expect(rig.getByRole('alert')).toContainText(
			"notes.txt isn't a .nam model or a .wav IR."
		);
		await expect(ir).toHaveAccessibleName('Cab IR: No IR');

		// Use puts one in the chain
		const v30 = irs.getByRole('listitem').filter({ hasText: 'V30 SM57' });
		await v30.getByRole('button', { name: 'Use: V30 SM57' }).click();
		await expect(ir).toHaveAccessibleName('Cab IR: V30 SM57');
		await expect(v30).toContainText('In use');

		// Files dropped anywhere on the page land here too: a model, by its extension.
		// Not in NAM mode, it's offered for NAM rather than put in the real amp's way.
		const dropped = readFileSync(MODEL_FIXTURE).toString('base64');
		await page.evaluate((base64) => {
			const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
			const transfer = new DataTransfer();
			transfer.items.add(new File([bytes], 'Dropped Plexi.nam'));
			for (const type of ['dragenter', 'dragover', 'drop']) {
				window.dispatchEvent(
					new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true })
				);
			}
		}, dropped);
		const models = page.getByRole('region', { name: 'NAM models' });
		await expect(models.getByRole('listitem')).toHaveCount(1);
		await expect(models.getByRole('listitem')).toContainText('Dropped Plexi');

		// A rename shows everywhere the file does, and lasts a reload
		await v30.getByRole('button', { name: 'Rename V30 SM57' }).click();
		await irs.getByLabel('New name for V30 SM57').fill('Mesa 4x12');
		await page.keyboard.press('Enter');
		await expect(ir).toHaveAccessibleName('Cab IR: Mesa 4x12');
		await page.reload();
		await expect(ir).toHaveAccessibleName('Cab IR: Mesa 4x12');
		await expect(irs.getByRole('listitem')).toHaveCount(2);

		// Removing asks first, says which saved rigs it touches, and comes out of them
		const saved = await openSavedRigs(page);
		await saved.getByLabel("Save what's dialed in").fill('Clean');
		await saved.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(saved.getByRole('button', { name: 'Load Clean' })).toContainText(
			'Real amp · Mesa 4x12'
		);
		await page.keyboard.press('Escape');
		const mesa = irs.getByRole('listitem').filter({ hasText: 'Mesa 4x12' });
		await expect(mesa).toContainText('1 saved rig');
		await mesa.getByRole('button', { name: 'Remove Mesa 4x12' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('One saved rig uses it');
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(irs.getByRole('listitem')).toHaveCount(2);
		await mesa.getByRole('button', { name: 'Remove Mesa 4x12' }).click();
		await dialog.getByRole('button', { name: 'Remove' }).click();
		await expect(irs.getByRole('listitem')).toHaveCount(1);
		await expect(ir).toHaveAccessibleName('Cab IR: No IR');
		await openSavedRigs(page);
		await expect(saved.getByRole('button', { name: 'Load Clean' })).toContainText(
			'Real amp · No IR'
		);
		await page.keyboard.press('Escape');

		// The model is offered for NAM, and using it goes there
		await models.getByRole('button', { name: 'Use in NAM: Dropped Plexi' }).click();
		await expect(rig.getByRole('button', { name: 'NAM', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(rigFile(page, 'Amp model')).toHaveAccessibleName('Amp model: Dropped Plexi');
	});

	test('a second IR blends with the first, and the blend is part of the rig', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Blend Song' });
		const wav = readFileSync(IR_FIXTURE);
		try {
			await page.goto('/rig');
			await chooseInput(page);
			const rig = board(page);
			const first = rigFile(page, 'Cab IR');
			const second = rigFile(page, 'Second IR');
			const blend = rig.getByRole('slider', { name: 'Mix', exact: true });

			// One IR is the whole sound: there's nothing to blend yet
			await rig
				.getByLabel('Cab IR file')
				.setInputFiles({ name: 'V30 SM57.wav', mimeType: 'audio/wav', buffer: wav });
			await expect(first).toHaveAccessibleName('Cab IR: V30 SM57');
			await expect(blend).toHaveAttribute('aria-disabled', 'true');
			await expect(blend).toHaveAttribute('aria-valuetext', 'Off');

			// A second one goes in beside it, at an even mix
			await rig
				.getByLabel('Second IR file')
				.setInputFiles({ name: 'V30 R121.wav', mimeType: 'audio/wav', buffer: wav });
			await expect(second).toHaveAccessibleName('Second IR: V30 R121');
			await expect(first).toHaveAccessibleName('Cab IR: V30 SM57');
			await expect(blend).toHaveAttribute('aria-disabled', 'false');
			await expect(blend).toHaveAttribute('aria-valuetext', '50 / 50');

			// Live, both load and the blend moves with no complaint
			const monitor = rig.getByRole('button', { name: 'Monitor' });
			await monitor.click();
			await expect(monitor).toHaveAttribute('aria-pressed', 'true');
			await blend.focus();
			await page.keyboard.press('ArrowUp');
			await page.keyboard.press('ArrowUp');
			await expect(blend).toHaveAttribute('aria-valuetext', '40 / 60');
			await expect(rig.getByRole('img', { name: 'Cab: two IRs, 40 to 60' })).toBeVisible();
			await expect(rig.getByRole('alert')).toHaveCount(0);

			// Both IRs and the blend are part of a saved rig
			const saved = await openSavedRigs(page);
			await saved.getByLabel("Save what's dialed in").fill('Two mics');
			await saved.getByRole('button', { name: 'Save', exact: true }).click();
			const twoMics = saved.getByRole('button', { name: 'Load Two mics' });
			await expect(twoMics).toContainText('Real amp · V30 SM57 + V30 R121');
			await expect(twoMics).toHaveAttribute('aria-pressed', 'true');
			await page.keyboard.press('Escape');
			await blend.focus();
			await page.keyboard.press('ArrowDown');
			await expect(rig.getByRole('button', { name: 'Saved rigs: Unsaved rig' })).toBeVisible();
			await page.keyboard.press('ArrowUp');
			await expect(rig.getByRole('button', { name: 'Saved rigs: Two mics' })).toBeVisible();

			// The practice panel shows the second IR and the blend once there is one
			// (under All controls), and can drop it
			await page.goto(`/songs/${song.id}/practice`);
			const panel = page.getByRole('region', { name: 'Rig', exact: true });
			await panel.getByRole('button', { name: 'All controls' }).click();
			const panelSecond = panel.getByRole('combobox', { name: 'Second IR', exact: true });
			await expect(panelSecond.locator('option:checked')).toHaveText('V30 R121');
			await expect(panel.getByRole('slider', { name: 'Blend' })).toHaveAttribute(
				'aria-valuetext',
				'40 / 60'
			);
			await panelSecond.selectOption('');
			await expect(panelSecond).toHaveCount(0);
			await expect(panel.getByRole('slider', { name: 'Blend' })).toHaveCount(0);

			// An IR sits in one place: choosing the second as the first moves it
			await page.goto('/rig');
			await pickRigFile(page, 'Second IR', 'V30 R121');
			await expect(blend).toHaveAttribute('aria-disabled', 'false');
			await pickRigFile(page, 'Cab IR', 'V30 R121');
			await expect(second).toHaveAccessibleName('Second IR: No second IR');
			await expect(blend).toHaveAttribute('aria-disabled', 'true');
		} finally {
			await safeDelete('songs', song.id);
		}
	});

	test('an uploaded IR follows the account to another device', async ({
		page,
		browser,
		workerStorageState
	}) => {
		await page.goto('/rig');
		await chooseInput(page);
		const cabIr = (on: Page) => rigFile(on, 'Cab IR');
		const irs = page.getByRole('region', { name: 'Cab IRs' });
		await board(page)
			.getByLabel('Cab IR file')
			.setInputFiles({
				name: 'Synced V30.wav',
				mimeType: 'audio/wav',
				buffer: readFileSync(IR_FIXTURE)
			});
		const row = irs.getByRole('listitem').filter({ hasText: 'Synced V30' });
		await expect(row).toBeVisible();
		await expect(row).not.toContainText('Not synced yet', { timeout: 10_000 });
		await expect(irs.getByTestId('rig-sync')).toHaveText('Synced');

		// Another device: the same account, in a browser that has never seen this rig
		const context = await browser.newContext({
			storageState: workerStorageState,
			baseURL: 'http://localhost:5173'
		});
		try {
			const other = await context.newPage();
			await other.goto('/rig');
			const otherIrs = other.getByRole('region', { name: 'Cab IRs' });
			const otherRow = otherIrs.getByRole('listitem').filter({ hasText: 'Synced V30' });
			await expect(otherRow).toBeVisible({ timeout: 10_000 });

			// It's the real file: it goes into the chain there
			await otherRow.getByRole('button', { name: 'Use: Synced V30' }).click();
			await expect(cabIr(other)).toHaveAccessibleName('Cab IR: Synced V30');

			// A rename there reaches the first device, where it's still the chosen IR
			await otherRow.getByRole('button', { name: 'Rename Synced V30' }).click();
			await otherIrs.getByLabel('New name for Synced V30').fill('Roadcase V30');
			await other.keyboard.press('Enter');
			await expect(
				otherIrs.getByRole('listitem').filter({ hasText: 'Roadcase V30' })
			).toBeVisible();
			await page.reload();
			await expect(cabIr(page)).toHaveAccessibleName('Cab IR: Roadcase V30', {
				timeout: 10_000
			});

			// Removing it there takes it off the account, and so off the first device
			await otherIrs.getByRole('button', { name: 'Remove Roadcase V30' }).click();
			const dialog = other.getByRole('dialog');
			await expect(dialog).toContainText('deleted from your account');
			await dialog.getByRole('button', { name: 'Remove' }).click();
			await expect(otherIrs.getByRole('listitem')).toHaveCount(0);
			await page.reload();
			await expect(irs.getByRole('listitem')).toHaveCount(0, { timeout: 10_000 });
			await expect(cabIr(page)).toHaveAccessibleName('Cab IR: No IR');
		} finally {
			await context.close();
		}
	});

	test('a first visit asks for an input, says what to do when refused, and then opens the board', async ({
		page
	}) => {
		// Every rig test launches with Chromium's fake permission UI, which counts as
		// access already given, and headless Chromium has no real prompt to answer. So
		// this stands in for a browser that hasn't been asked yet, the way browsers
		// behave: inputs have no names until access is given, and the answer can be no.
		await page.addInitScript(() => {
			const devices = navigator.mediaDevices;
			const enumerate = devices.enumerateDevices.bind(devices);
			const getUserMedia = devices.getUserMedia.bind(devices);
			const access = { allowed: false, refuse: true };
			(window as unknown as { rigAccess: typeof access }).rigAccess = access;
			devices.enumerateDevices = async () => {
				const all = await enumerate();
				if (access.allowed) return all;
				return all.map(
					(device) =>
						({ deviceId: '', groupId: '', kind: device.kind, label: '' }) as MediaDeviceInfo
				);
			};
			devices.getUserMedia = async (constraints) => {
				if (access.refuse) throw new DOMException('Permission denied', 'NotAllowedError');
				const stream = await getUserMedia(constraints);
				access.allowed = true;
				return stream;
			};
		});
		await page.goto('/rig');
		const rig = board(page);

		// The one thing to do, and both ways of plugging in explained
		await expect(rig.getByText('Plug in and play')).toBeVisible();
		const choose = rig.getByRole('button', { name: 'Choose an input' });
		await expect(rig.getByText('Real amp', { exact: true })).toBeVisible();
		await expect(rig.getByText('NAM', { exact: true })).toBeVisible();
		await expect(rig.getByRole('button', { name: 'Monitor' })).toHaveCount(0);

		// The library doesn't wait on an input
		await expect(page.getByRole('region', { name: 'Cab IRs' })).toBeVisible();

		// Refused: it says where to allow it, and the button is there to try again
		await choose.click();
		await expect(rig.getByRole('alert')).toContainText('Input access is blocked for this site.');
		await expect(choose).toBeEnabled();

		// Allowed: the board, with the inputs named and the complaint gone
		await page.evaluate(() => {
			(window as unknown as { rigAccess: { refuse: boolean } }).rigAccess.refuse = false;
		});
		await choose.click();
		await expect(rig.getByText('Plug in and play')).toHaveCount(0);
		await choose.click();
		const input = rig.getByRole('combobox', { name: 'Input', exact: true });
		await expect(input).toBeVisible();
		await expect(input.locator('option:not([disabled])').first()).not.toHaveText('Unnamed input');
		await expect(rig.getByRole('alert')).toHaveCount(0);
		await expect(rig.getByTestId('rig-status')).toHaveText('Choose an input to get going.');
	});

	test('the meters read only while the rig is live, and the footer says what is missing', async ({
		page
	}) => {
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const status = rig.getByTestId('rig-status');
		// The meters are pictures, so they carry their level in an attribute
		const inputReading = rig.getByTestId('rig-input-meter').locator('[data-reading]');
		const outputReading = rig.getByTestId('rig-output-meter').locator('[data-reading]');
		const dark = '--';
		const reading = /^-?\d+$/;
		await expect(inputReading).toHaveAttribute('data-reading', dark);
		await expect(outputReading).toHaveAttribute('data-reading', dark);

		// NAM with nothing to model with says so, before and after going live
		await rig.getByRole('button', { name: 'NAM', exact: true }).click();
		await expect(status).toHaveText('Pick an amp model, then switch the rig on.');
		const monitor = rig.getByRole('button', { name: 'Monitor' });
		await monitor.click();
		await expect(monitor).toHaveAttribute('aria-pressed', 'true');
		await expect(status).toHaveText("Live, with no amp model: that's your guitar dry.");

		// Live, both ends of the chain read a level
		await expect(inputReading).toHaveAttribute('data-reading', reading, { timeout: 10_000 });
		await expect(outputReading).toHaveAttribute('data-reading', reading, { timeout: 10_000 });

		// The real amp with no IR gets its own warning
		await rig.getByRole('button', { name: 'Real amp' }).click();
		await expect(status).toHaveText('Live, with no cab IR: a line out sounds harsh without one.');

		// The input meter sits after the gain: cut the gain and the reading falls
		const level = async () => Number(await inputReading.getAttribute('data-reading'));
		const before = await level();
		const gain = rig.getByRole('slider', { name: 'Input gain', exact: true });
		await gain.focus();
		await page.keyboard.press('Home');
		await expect(gain).toHaveAttribute('aria-valuetext', '-24.0 dB');
		await expect.poll(level, { timeout: 15_000 }).toBeLessThanOrEqual(before - 12);

		// Off, the meters go dark and the readings clear
		await monitor.click();
		await expect(monitor).toHaveAttribute('aria-pressed', 'false');
		await expect(inputReading).toHaveAttribute('data-reading', dark);
		await expect(outputReading).toHaveAttribute('data-reading', dark);
		await expect(rig.getByTestId('rig-latency')).toHaveCount(0);
		await expect(status).toHaveText('Ready. Switch the rig on and play.');
	});

	test('an IR added while the account is out of reach is sent up once it is back', async ({
		page,
		browser,
		workerStorageState
	}) => {
		// Supabase's client tries a failed read a few more times before it gives up
		test.setTimeout(90_000);
		await page.route(toAccount, (route) => route.abort());
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const irs = page.getByRole('region', { name: 'Cab IRs' });
		const sync = irs.getByTestId('rig-sync');
		await expect(sync).toContainText("Couldn't sync.", { timeout: 30_000 });

		// The rig doesn't wait for the account: the IR is kept here and goes in the chain
		await rig.getByLabel('Cab IR file').setInputFiles({
			name: 'Offline V30.wav',
			mimeType: 'audio/wav',
			buffer: readFileSync(IR_FIXTURE)
		});
		await expect(rigFile(page, 'Cab IR')).toHaveAccessibleName('Cab IR: Offline V30');
		const row = irs.getByRole('listitem');
		await expect(row).toContainText('Not synced yet');

		// Renaming it here is fine too: the account has nothing to disagree with yet
		await row.getByRole('button', { name: 'Rename Offline V30' }).click();
		await irs.getByLabel('New name for Offline V30').fill('Offline Mesa');
		await page.keyboard.press('Enter');
		await expect(row).toContainText('Offline Mesa');

		// Back in reach: one tap sends it up, under the name it has now
		await page.unroute(toAccount);
		await sync.getByRole('button', { name: 'Try again' }).click();
		await expect(sync).toHaveText('Synced', { timeout: 30_000 });
		await expect(row).not.toContainText('Not synced yet');

		const context = await browser.newContext({
			storageState: workerStorageState,
			baseURL: 'http://localhost:5173'
		});
		try {
			const other = await context.newPage();
			await other.goto('/rig');
			await expect(
				other.getByRole('region', { name: 'Cab IRs' }).getByRole('listitem')
			).toContainText('Offline Mesa', { timeout: 10_000 });
		} finally {
			await context.close();
		}

		// Out of reach again, a synced IR isn't renamed or removed only here: that
		// would come undone on the next sync, so it says why and leaves it alone
		await page.route(toAccount, (route) => route.abort());
		await row.getByRole('button', { name: 'Rename Offline Mesa' }).click();
		await irs.getByLabel('New name for Offline Mesa').fill('Renamed nowhere');
		await page.keyboard.press('Enter');
		await expect(rig.getByRole('alert')).toContainText("Couldn't rename that IR in your account.");
		await expect(row).toContainText('Offline Mesa');

		await row.getByRole('button', { name: 'Remove Offline Mesa' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('button', { name: 'Remove' }).click();
		await expect(rig.getByRole('alert')).toContainText(
			"Couldn't remove that IR from your account."
		);
		await expect(irs.getByRole('listitem')).toHaveCount(1);

		// In reach, it goes, and the complaint goes with it
		await page.unroute(toAccount);
		await row.getByRole('button', { name: 'Remove Offline Mesa' }).click();
		await dialog.getByRole('button', { name: 'Remove' }).click();
		await expect(irs.getByRole('listitem')).toHaveCount(0);
		await expect(rig.getByRole('alert')).toHaveCount(0);
	});

	test('a TONE3000 IR goes into the slot it was browsed from, and never to the account', async ({
		page,
		context
	}) => {
		const fake = fakeTone3000();
		await context.route(`${T3K}/**`, fake.handle);
		// Anything written to the account's IRs: a TONE3000 file must cause none
		const written: string[] = [];
		page.on('request', (request) => {
			if (request.method() !== 'GET' && toAccount(new URL(request.url()))) {
				written.push(`${request.method()} ${request.url()}`);
			}
		});

		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const first = rigFile(page, 'Cab IR');
		const second = rigFile(page, 'Second IR');
		await second.click();
		const browseSecond = rig.getByRole('button', {
			name: 'Browse TONE3000 for a second cab IR'
		});
		test.skip(
			(await browseSecond.count()) === 0,
			'The dev server has no PUBLIC_TONE3000_CLIENT_ID (a reused server needs one in .env)'
		);

		// Browsed from the second IR, a one-file cab goes straight into the second slot
		await browseSecond.click();
		await expect(second).toHaveAccessibleName('Second IR: V30 Test – SM57');
		await expect(first).toHaveAccessibleName('Cab IR: No IR');
		await rig.getByRole('button', { name: 'Close V30 Test' }).click();
		await expect(rig.getByText('By Cab Maker · CC0 · On TONE3000')).toBeVisible();

		// Browsed from the first, the copy already here is offered, and using it moves it
		await page.keyboard.press('Escape');
		await first.click();
		await rig.getByRole('button', { name: 'Browse TONE3000 for cab IRs' }).click();
		const card = rig.getByRole('list', { name: 'Files in V30 Test' });
		await card.getByRole('button', { name: 'Use SM57' }).click();
		await expect(first).toHaveAccessibleName('Cab IR: V30 Test – SM57');
		await expect(second).toHaveAccessibleName('Second IR: No second IR');
		expect(fake.downloadAuth).toHaveLength(1);

		// It's kept on this device only, with its maker beside it in the library
		const irs = page.getByRole('region', { name: 'Cab IRs' });
		const row = irs.getByRole('listitem').filter({ hasText: 'V30 Test' });
		await expect(row).toContainText('By Cab Maker · CC0');
		await expect(row).toContainText('This device only');
		await expect(irs.getByTestId('rig-sync')).toHaveText('Synced');
		await page.reload();
		await expect(row).toContainText('This device only');
		await expect(irs.getByTestId('rig-sync')).toHaveText('Synced', { timeout: 10_000 });
		expect(written).toEqual([]);
	});

	test('settings from before modes and blending still load, and bad saved rigs are dropped', async ({
		page
	}) => {
		// What an older version left behind: one flat setup, an IR that's long gone,
		// and a list of saved rigs that's been through the wars
		await page.addInitScript(() => {
			if (localStorage.getItem('rig-test-seeded')) return;
			localStorage.setItem('rig-test-seeded', '1');
			localStorage.setItem(
				'practice:rig:v1',
				JSON.stringify({
					deviceId: null,
					buffer: 'normal',
					inputDb: 3,
					level: 0.5,
					lowCut: 80,
					highCut: 8000,
					irId: 'an-ir-that-is-gone'
				})
			);
			localStorage.setItem(
				'practice:rig:presets:v1',
				JSON.stringify([
					{ id: 'kept', name: 'Old favourite', mode: 'amp', setup: { inputDb: -6, level: 0.4 } },
					{ id: 'blank', name: '   ', mode: 'amp', setup: {} },
					{ name: 'No id', mode: 'nam', setup: {} },
					'not a rig at all'
				])
			);
		});
		await page.goto('/rig');
		const rig = board(page);

		// The flat setup was the real amp's, and comes back as it
		await expect(rig.getByRole('button', { name: 'Real amp' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(rig.getByRole('slider', { name: 'Input gain' })).toHaveAttribute(
			'aria-valuetext',
			'+3.0 dB'
		);
		await expect(rig.getByRole('slider', { name: 'Level' })).toHaveAttribute(
			'aria-valuetext',
			'50%'
		);
		await expect(rig.getByRole('slider', { name: 'High pass', exact: true })).toHaveAttribute(
			'aria-valuetext',
			'80 Hz'
		);
		await expect(rig.getByRole('slider', { name: 'Low pass', exact: true })).toHaveAttribute(
			'aria-valuetext',
			'8.0 kHz'
		);
		await rig.getByRole('button', { name: 'Choose an input' }).click();
		await expect(rig.getByRole('combobox', { name: 'Buffer size' })).toHaveValue('normal');
		await page.keyboard.press('Escape');

		// The IR that's gone is forgotten, and with one IR at most there's no blend
		await expect(rigFile(page, 'Cab IR')).toHaveAccessibleName('Cab IR: No IR');
		await expect(rigFile(page, 'Second IR')).toHaveAccessibleName('Second IR: No second IR');
		await expect(rig.getByRole('slider', { name: 'Mix', exact: true })).toHaveAttribute(
			'aria-valuetext',
			'Off'
		);

		// NAM starts from the defaults, low on purpose
		await rig.getByRole('button', { name: 'NAM', exact: true }).click();
		await expect(rig.getByRole('slider', { name: 'Level' })).toHaveAttribute(
			'aria-valuetext',
			'30%'
		);

		// What came later starts out doing nothing: the gate off, the tone stack flat
		await expect(rig.getByRole('switch', { name: 'Gate' })).toHaveAttribute(
			'aria-checked',
			'false'
		);
		await expect(rig.getByRole('slider', { name: 'Amp gain' })).toHaveAttribute(
			'aria-valuetext',
			'0.0 dB'
		);
		for (const name of ['Bass', 'Mid', 'Treble', 'Presence', 'Depth']) {
			await expect(rig.getByRole('slider', { name, exact: true })).toHaveAttribute(
				'aria-valuetext',
				'5.0'
			);
		}

		// Only the saved rig that makes sense survives, with what it lacked filled in
		const saved = await openSavedRigs(page);
		await expect(saved.getByRole('listitem')).toHaveCount(1);
		const old = saved.getByRole('button', { name: 'Load Old favourite' });
		await expect(old).toContainText('Real amp · No IR');
		await old.click();
		await expect(old).toHaveAttribute('aria-pressed', 'true');
		await expect(rig.getByRole('slider', { name: 'Input gain' })).toHaveAttribute(
			'aria-valuetext',
			'-6.0 dB'
		);
		await expect(rig.getByRole('slider', { name: 'Level' })).toHaveAttribute(
			'aria-valuetext',
			'40%'
		);
	});

	test('puts a pedal in front of the NAM amp, with a footswitch and Boost', async ({ page }) => {
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const pedalUnit = rig.getByRole('group', { name: 'Pedal', exact: true });

		// A real amp's pedals are real ones: the unit is NAM's, and so is Master
		await expect(pedalUnit).toHaveCount(0);
		const master = rig.getByRole('slider', { name: 'Master' });
		await expect(master).toHaveCount(0);
		await rig.getByRole('button', { name: 'NAM', exact: true }).click();
		await master.focus();
		await page.keyboard.press('ArrowUp');
		await expect(master).toHaveAttribute('aria-valuetext', '+0.5 dB');
		const footswitch = pedalUnit.getByRole('button', { name: 'Pedal on' });
		const boost = pedalUnit.getByRole('slider', { name: 'Boost' });
		await expect(footswitch).toBeDisabled();
		await expect(boost).toHaveAttribute('aria-disabled', 'true');

		// Choosing a capture steps on it
		await pedalUnit.getByLabel('Pedal file').setInputFiles({
			name: 'Klone.nam',
			mimeType: 'application/octet-stream',
			buffer: readFileSync(MODEL_FIXTURE)
		});
		const pedal = rigFile(page, 'Pedal');
		await expect(pedal).toHaveAccessibleName('Pedal: Klone');
		await expect(footswitch).toHaveAttribute('aria-pressed', 'true');
		await boost.focus();
		await page.keyboard.press('ArrowUp');
		await expect(boost).toHaveAttribute('aria-valuetext', '+0.5 dB');

		// Live through it, with no amp yet
		await rig.getByRole('button', { name: 'Monitor' }).click();
		const status = rig.getByTestId('rig-status');
		await expect(status).toHaveText('Live, through the pedal with no amp model.', {
			timeout: 10_000
		});

		// Off, it's out of the chain and Boost waits for it; a saved rig keeps both
		await footswitch.click();
		await expect(footswitch).toHaveAttribute('aria-pressed', 'false');
		await expect(boost).toHaveAttribute('aria-disabled', 'true');
		await expect(status).toHaveText("Live, with no amp model: that's your guitar dry.");
		const saved = await openSavedRigs(page);
		await saved.getByLabel("Save what's dialed in").fill('Bypassed');
		await saved.getByRole('button', { name: 'Save', exact: true }).click();
		const bypassed = saved.getByRole('button', { name: 'Load Bypassed' });
		await expect(bypassed).toContainText('NAM · Klone (off) · No amp model · No IR');
		await page.keyboard.press('Escape');
		await footswitch.click();
		await expect(rig.getByRole('button', { name: 'Saved rigs: Unsaved rig' })).toBeVisible();
		await master.focus();
		await page.keyboard.press('ArrowUp');
		await openSavedRigs(page);
		await bypassed.click();
		await page.keyboard.press('Escape');
		await expect(footswitch).toHaveAttribute('aria-pressed', 'false');
		await expect(boost).toHaveAttribute('aria-valuetext', '+0.5 dB');
		await expect(master).toHaveAttribute('aria-valuetext', '+0.5 dB');

		// Removing the capture takes it off the board and out of the saved rig
		const models = page.getByRole('region', { name: 'NAM models' });
		const klone = models.getByRole('listitem').filter({ hasText: 'Klone' });
		await expect(klone).toContainText('In use');
		await expect(klone).toContainText('1 saved rig');
		await klone.getByRole('button', { name: 'Remove Klone' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
		await expect(pedal).toHaveAccessibleName('Pedal: No pedal');
		await expect(footswitch).toBeDisabled();
		await openSavedRigs(page);
		await expect(bypassed).toContainText('NAM · No amp model · No IR');
	});

	test('lists amps for the amp and pedals for the pedal, and sorts what was there before', async ({
		page
	}) => {
		const capture = JSON.parse(readFileSync(MODEL_FIXTURE, 'utf8'));
		const nam = (name: string, gearType: string | null) => ({
			name: `${name}.nam`,
			mimeType: 'application/octet-stream',
			buffer: Buffer.from(
				JSON.stringify({ ...capture, metadata: { ...capture.metadata, gear_type: gearType } })
			)
		});
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		await rig.getByRole('button', { name: 'NAM', exact: true }).click();
		const models = page.getByRole('region', { name: 'NAM models' });
		const amps = models.getByRole('list', { name: 'Amps' }).getByRole('listitem');
		const pedals = models.getByRole('list', { name: 'Pedals' }).getByRole('listitem');
		const choices = async (slot: 'Amp model' | 'Pedal') => {
			await rigFile(page, slot).click();
			const names = await rig
				.getByRole('list', { name: `${slot} choices` })
				.getByRole('button')
				.allTextContents();
			await page.keyboard.press('Escape');
			return names.map((name) => name.trim());
		};

		// A batch goes by what each file says it is, and an unlabelled one is taken for an amp
		await models
			.getByLabel('Add NAM models')
			.setInputFiles([nam('Plexi', 'amp_cab'), nam('Screamer', 'pedal'), nam('Mystery', null)]);
		await expect(amps).toHaveCount(2);
		await expect(pedals).toHaveCount(1);
		expect(await choices('Amp model')).toEqual(['No amp model', 'Plexi', 'Mystery']);
		expect(await choices('Pedal')).toEqual(['No pedal', 'Screamer']);

		// A wrong guess is put right from the library, and Use plugs each in where it belongs
		await models.getByRole('button', { name: 'Move Mystery to pedals' }).click();
		expect(await choices('Amp model')).toEqual(['No amp model', 'Plexi']);
		expect(await choices('Pedal')).toEqual(['No pedal', 'Screamer', 'Mystery']);
		await models.getByRole('button', { name: 'Use: Mystery' }).click();
		await expect(rigFile(page, 'Pedal')).toHaveAccessibleName('Pedal: Mystery');
		await expect(rigFile(page, 'Amp model')).toHaveAccessibleName('Amp model: No amp model');

		// The menu a file is added from has the last word over its label
		await rig.getByLabel('Pedal file').setInputFiles(nam('Preamp in a box', 'amp'));
		await expect(rigFile(page, 'Pedal')).toHaveAccessibleName('Pedal: Preamp in a box');
		await pickRigFile(page, 'Pedal', 'Mystery');

		// Files from before the two were told apart: sorted on the next visit, by their
		// label, or failing that by where they're plugged in
		await page.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const open = indexedDB.open('setlist-rig');
				open.onsuccess = () => resolve(open.result);
				open.onerror = () => reject(open.error);
			});
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction('models', 'readwrite');
				const store = tx.objectStore('models');
				const all = store.getAll();
				all.onsuccess = () => {
					for (const { gear: _, ...record } of all.result) store.put(record);
				};
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
			db.close();
		});
		await page.reload();
		await expect(pedals).toHaveCount(2);
		await expect(pedals.nth(0)).toContainText('Screamer');
		await expect(pedals.nth(1)).toContainText('Mystery');
		await expect(amps).toHaveCount(2);
	});

	test('keeps at most 24 saved rigs, and still lets one be saved over', async ({ page }) => {
		await page.addInitScript(() => {
			if (localStorage.getItem('rig-test-seeded')) return;
			localStorage.setItem('rig-test-seeded', '1');
			localStorage.setItem(
				'practice:rig:presets:v1',
				JSON.stringify(
					Array.from({ length: 24 }, (_, i) => ({
						id: `rig-${i + 1}`,
						name: `Rig ${i + 1}`,
						mode: 'amp',
						setup: { level: 0.1 }
					}))
				)
			);
		});
		await page.goto('/rig');
		const saved = await openSavedRigs(page);
		const name = saved.getByLabel("Save what's dialed in");
		await expect(saved.getByRole('listitem')).toHaveCount(24);

		await name.fill('One too many');
		await saved.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(saved.getByRole('alert')).toContainText("That's 24 saved rigs");
		await expect(saved.getByRole('listitem')).toHaveCount(24);

		// A name that's taken isn't a new rig: it saves over the one there
		await name.fill('rig 7');
		await expect(saved.getByRole('alert')).toHaveCount(0);
		await saved.getByRole('button', { name: 'Update', exact: true }).click();
		await expect(saved.getByRole('listitem')).toHaveCount(24);
		await expect(saved.getByRole('button', { name: 'Load rig 7' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		// A blank name is asked for, and a name another rig has is turned away
		await saved.getByRole('button', { name: 'Rename Rig 1', exact: true }).click();
		await saved.getByLabel('New name for Rig 1', { exact: true }).fill('Rig 2');
		await page.keyboard.press('Enter');
		await expect(saved.getByRole('alert')).toContainText("There's already a rig called Rig 2.");
		await expect(saved.getByRole('button', { name: 'Load Rig 1', exact: true })).toBeVisible();
	});

	test('shapes the tone from the knobs or the display, and steps through saved rigs', async ({
		page
	}) => {
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const value = (name: string) => rig.getByRole('slider', { name, exact: true });

		// A real amp has its own tone stack, but it gets the two filters, off to start with
		await expect(value('High pass')).toHaveAttribute('aria-valuetext', 'Off');
		await expect(value('Low pass')).toHaveAttribute('aria-valuetext', 'Off');
		await value('High pass').focus();
		await page.keyboard.press('ArrowUp');
		await expect(value('High pass')).toHaveAttribute('aria-valuetext', '21 Hz');
		await page.keyboard.press('End');
		await expect(value('High pass')).toHaveAttribute('aria-valuetext', '250 Hz');
		await expect(value('High pass band')).toHaveAttribute('aria-valuetext', '250 Hz');
		await value('Low pass').focus();
		await page.keyboard.press('Home');
		await expect(value('Low pass')).toHaveAttribute('aria-valuetext', '2.0 kHz');
		await value('High pass').dblclick();
		await value('Low pass').dblclick();
		await expect(value('High pass')).toHaveAttribute('aria-valuetext', 'Off');
		await expect(value('Low pass band')).toHaveAttribute('aria-valuetext', 'Off');
		await expect(value('Mid band')).toHaveCount(0);
		await expect(rig.getByRole('group', { name: 'Real amp', exact: true })).toBeVisible();

		await rig.getByRole('button', { name: 'NAM', exact: true }).click();
		// The EQ curve does nothing when every point on it is at one height
		const curveIsFlat = async () => {
			const d = (await rig.getByTestId('rig-eq-curve').getAttribute('d')) ?? '';
			return new Set([...d.matchAll(/ (-?[\d.]+)/g)].map((point) => point[1])).size === 1;
		};
		await expect.poll(curveIsFlat).toBe(true);

		// A knob and its dot are one control: turning either moves both, and the curve
		await value('Mid').focus();
		await page.keyboard.press('PageDown');
		await expect(value('Mid')).toHaveAttribute('aria-valuetext', '4.5');
		await expect(value('Mid band')).toHaveAttribute('aria-valuetext', '-1.0 dB');
		await expect.poll(curveIsFlat).toBe(false);

		// Dragged up, the dot brings the knob with it and opens its own panel
		const dot = (await value('Mid band').boundingBox())!;
		const x = dot.x + dot.width / 2;
		const y = dot.y + dot.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y - 40, { steps: 5 });
		await page.mouse.up();
		await expect
			.poll(async () => Number(await value('Mid').getAttribute('aria-valuenow')))
			.toBeGreaterThan(5);
		const panel = rig.getByRole('group', { name: 'Mid band' });
		await expect(panel).toBeVisible();
		await panel.getByRole('button', { name: 'Set this band flat' }).click();
		await expect(value('Mid')).toHaveAttribute('aria-valuetext', '5.0');
		await expect.poll(curveIsFlat).toBe(true);
		await panel.getByRole('button', { name: 'Close' }).click();
		await expect(panel).toHaveCount(0);

		// Switched off, the tone stack is left out of the curve but keeps its settings
		await value('Bass').focus();
		await page.keyboard.press('End');
		await expect(value('Bass band')).toHaveAttribute('aria-valuetext', '+10.0 dB');
		await expect.poll(curveIsFlat).toBe(false);
		await rig.getByRole('switch', { name: 'Amp EQ' }).click();
		await expect.poll(curveIsFlat).toBe(true);
		await expect(value('Bass')).toHaveAttribute('aria-valuetext', '10.0');
		await rig.getByRole('switch', { name: 'Amp EQ' }).click();

		// An IR draws the cab
		await expect(rig.getByTestId('rig-cab-curve')).toHaveCount(0);
		await rig.getByLabel('Cab IR file').setInputFiles(IR_FIXTURE);
		await expect(rig.getByTestId('rig-cab-curve')).toBeAttached();

		// Gate, Gain and tone are all part of a saved rig, and the arrows walk the list
		await rig.getByRole('switch', { name: 'Gate' }).click();
		await value('Amp gain').focus();
		await page.keyboard.press('ArrowUp');
		const saved = await openSavedRigs(page);
		await saved.getByLabel("Save what's dialed in").fill('Tight');
		await saved.getByRole('button', { name: 'Save', exact: true }).click();
		await page.keyboard.press('Escape');
		await rig.getByRole('switch', { name: 'Gate' }).click();
		await value('Bass').focus();
		await page.keyboard.press('Home');
		await openSavedRigs(page);
		await saved.getByLabel("Save what's dialed in").fill('Loose');
		await saved.getByRole('button', { name: 'Save', exact: true }).click();
		await page.keyboard.press('Escape');
		await expect(rig.getByRole('button', { name: 'Saved rigs: Loose' })).toBeVisible();
		await rig.getByRole('button', { name: 'Next saved rig' }).click();
		await expect(rig.getByRole('button', { name: 'Saved rigs: Tight' })).toBeVisible();
		await expect(rig.getByRole('switch', { name: 'Gate' })).toHaveAttribute('aria-checked', 'true');
		await expect(value('Bass')).toHaveAttribute('aria-valuetext', '10.0');
		await expect(value('Amp gain')).toHaveAttribute('aria-valuetext', '+0.5 dB');

		// Both the sound and how the display is looked at are there after a reload
		await rig.getByRole('button', { name: 'Range: 48 dB' }).click();
		await rig.getByRole('switch', { name: 'Analyzer' }).click();
		await page.reload();
		await expect(rig.getByRole('button', { name: 'Range: 24 dB' })).toBeVisible();
		await expect(rig.getByRole('switch', { name: 'Analyzer' })).toHaveAttribute(
			'aria-checked',
			'false'
		);
		await expect(value('Bass')).toHaveAttribute('aria-valuetext', '10.0');
	});

	test('the gate shuts on a quiet guitar and opens for a loud one', async ({ page }) => {
		// The fake device only beeps, so the interface here is a steady tone with a volume
		await page.addInitScript(() => {
			navigator.mediaDevices.getUserMedia = async () => {
				const ctx = new AudioContext({ sampleRate: 48000 });
				await ctx.resume();
				const osc = ctx.createOscillator();
				osc.frequency.value = 220;
				const gain = ctx.createGain();
				gain.gain.value = 0.3;
				const out = ctx.createMediaStreamDestination();
				osc.connect(gain).connect(out);
				osc.start();
				(window as unknown as { guitar: AudioParam }).guitar = gain.gain;
				return out.stream;
			};
		});
		const loudness = (gain: number) =>
			page.evaluate((value) => {
				(window as unknown as { guitar: AudioParam }).guitar.value = value;
			}, gain);
		await page.goto('/rig');
		await chooseInput(page);
		const rig = board(page);
		const shut = rig.getByTestId('rig-gate-shut');
		const out = rig.getByTestId('rig-output-meter').locator('[data-reading]');
		await rig.getByRole('switch', { name: 'Gate' }).click();
		await rig.getByRole('button', { name: 'Monitor' }).click();
		await expect(out).toHaveAttribute('data-reading', /^-?\d+$/, { timeout: 10_000 });
		await expect(shut).toHaveCount(0);

		// About -70 dB, under the threshold's -60
		await loudness(0.0003);
		await expect(shut).toBeVisible({ timeout: 10_000 });
		await expect(out).toHaveAttribute('data-reading', '--', { timeout: 10_000 });
		await loudness(0.3);
		await expect(shut).toHaveCount(0);
		await expect(out).toHaveAttribute('data-reading', /^-?\d+$/, { timeout: 10_000 });
	});
});
