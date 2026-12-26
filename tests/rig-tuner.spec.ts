/**
 * The tuner, on the Rig page and the practice panel.
 *
 * Chromium's fake capture device only beeps, so it can't hold a note. Instead the
 * interface is a steady tone: getUserMedia hands back an oscillator's stream, and the
 * test retunes it through `window.tunerTone`. That makes what the tuner hears exact,
 * so the note and the cents can be asserted.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createSong } from './helpers/factories';
import { safeDelete } from './helpers/cleanup';
import { chooseRigInput } from './helpers/rig';

test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	}
});

/** The interface plays a sine at `hz`, and keeps playing it until it's retuned */
async function playTone(page: Page, hz: number) {
	await page.addInitScript((start: number) => {
		const devices = navigator.mediaDevices;
		let osc: OscillatorNode | null = null;
		let frequency = start;
		(window as unknown as { tunerTone: (hz: number) => void }).tunerTone = (hz) => {
			frequency = hz;
			if (osc) osc.frequency.value = hz;
		};
		devices.getUserMedia = async () => {
			const ctx = new AudioContext({ sampleRate: 48000 });
			await ctx.resume();
			osc = ctx.createOscillator();
			osc.frequency.value = frequency;
			const gain = ctx.createGain();
			gain.gain.value = 0.3;
			const out = ctx.createMediaStreamDestination();
			osc.connect(gain).connect(out);
			osc.start();
			return out.stream;
		};
	}, hz);
}

async function chooseInput(page: Page, panel: ReturnType<Page['getByRole']>) {
	const input = panel.getByRole('combobox', { name: 'Input', exact: true });
	await expect(input).toBeVisible();
	const deviceId = await input.locator('option:not([disabled])').first().getAttribute('value');
	expect(deviceId).toBeTruthy();
	await input.selectOption(deviceId!);
}

test.describe('Tuner', () => {
	test('turns the rig on, names the note, reads cents, and mutes the headphones', async ({
		page
	}) => {
		await playTone(page, 110);
		await page.goto('/rig');
		const board = page.getByRole('region', { name: 'Rig', exact: true });
		await chooseRigInput(page);

		const tuner = board.getByRole('button', { name: 'Tuner' });
		const monitor = board.getByRole('button', { name: 'Monitor' });
		await expect(monitor).toHaveAttribute('aria-pressed', 'false');

		// One press plugs in and tunes
		await tuner.click();
		await expect(tuner).toHaveAttribute('aria-pressed', 'true');
		await expect(monitor).toHaveAttribute('aria-pressed', 'true');
		await expect(board.getByTestId('tuner-note')).toHaveText('A2', { timeout: 10_000 });
		await expect(board.getByTestId('tuner-cents')).toHaveText('0 cents');
		await expect(board.getByText('A2, in tune')).toBeAttached();

		// 112 Hz is 31 cents sharp of A
		await page.evaluate(() =>
			(window as unknown as { tunerTone: (hz: number) => void }).tunerTone(112)
		);
		await expect(board.getByTestId('tuner-cents')).toHaveText(/^\+3[0-2] cents$/, {
			timeout: 10_000
		});
		await expect(board.getByText(/A2, 3[0-2] cents sharp/)).toBeAttached();

		// Another string: low E, flat
		await page.evaluate(() =>
			(window as unknown as { tunerTone: (hz: number) => void }).tunerTone(81)
		);
		await expect(board.getByTestId('tuner-note')).toHaveText('E2', { timeout: 10_000 });
		await expect(board.getByText(/E2, \d+ cents flat/)).toBeAttached();

		// The headphones go quiet while tuning, and come back after
		const output = board.getByTestId('rig-output-meter').locator('[data-reading]');
		await expect(output).toHaveAttribute('data-reading', '--', { timeout: 10_000 });
		await tuner.click();
		await expect(tuner).toHaveAttribute('aria-pressed', 'false');
		await expect(board.getByTestId('tuner-readout')).toHaveCount(0);
		await expect(output).toHaveAttribute('data-reading', /^-?\d+$/, { timeout: 10_000 });
		await expect(monitor).toHaveAttribute('aria-pressed', 'true');

		// Leaving with it on turns it off: muted headphones with no tuner in sight would
		// look like the rig had died. The rig itself carries on.
		await tuner.click();
		await expect(tuner).toHaveAttribute('aria-pressed', 'true');
		await page.locator('a[href="/dashboard"]:visible').first().click();
		await expect(page).toHaveURL(/\/dashboard/);
		await page.locator('a[href="/rig"]:visible').first().click();
		await expect(page).toHaveURL(/\/rig/);
		await expect(tuner).toHaveAttribute('aria-pressed', 'false');
		await expect(monitor).toHaveAttribute('aria-pressed', 'true');

		// Turning the rig off turns the tuner off with it
		await tuner.click();
		await expect(tuner).toHaveAttribute('aria-pressed', 'true');
		await monitor.click();
		await expect(tuner).toHaveAttribute('aria-pressed', 'false');
	});

	test('T toggles it on a practice screen, and not while typing', async ({ page, testUser }) => {
		await playTone(page, 110);
		const song = await createSong(page, testUser.id, { title: 'Tuner Song' });
		try {
			await page.goto(`/songs/${song.id}/practice`);
			const panel = page.getByRole('region', { name: 'Rig', exact: true });
			await chooseInput(page, panel);
			const tuner = panel.getByRole('button', { name: 'Tuner' });

			await page.locator('body').click({ position: { x: 1, y: 1 } });
			await page.keyboard.press('t');
			await expect(tuner).toHaveAttribute('aria-pressed', 'true');
			// The panel shows the reading in place of the knobs
			await expect(panel.getByTestId('tuner-note')).toHaveText('A2', { timeout: 10_000 });
			await expect(panel.getByRole('slider', { name: 'Level' })).toHaveCount(0);

			// Typing a note about the song is not tuning
			await page.getByRole('button', { name: 'Learning', exact: true }).click();
			const notes = page.getByRole('textbox', { name: 'Note to self' });
			await notes.click();
			await page.keyboard.type('t');
			await expect(notes).toHaveValue('t');
			await expect(tuner).toHaveAttribute('aria-pressed', 'true');

			await page.locator('body').click({ position: { x: 1, y: 1 } });
			await page.keyboard.press('T');
			await expect(tuner).toHaveAttribute('aria-pressed', 'false');
			await expect(panel.getByRole('slider', { name: 'Level' })).toBeVisible();
		} finally {
			await safeDelete('songs', song.id);
		}
	});
});
