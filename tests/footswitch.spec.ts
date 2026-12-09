/**
 * Footswitches: a page turner (keys) and a MIDI pedal, bound in Settings and pressed on
 * a shed screen and the Rig page.
 *
 * Bindings live in this browser's localStorage, and each test has a fresh context, so
 * every test starts from the defaults (Page Down and Page Up). There's no MIDI device
 * in a headless browser, so `navigator.requestMIDIAccess` is replaced by one fake input
 * the test plays through `window.fakeMidi`.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { createSong, createSongAudio } from './helpers/factories';
import { cleanupSongAudio, safeDelete } from './helpers/cleanup';

test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	}
});

function footswitch(page: Page) {
	return page.getByRole('region', { name: 'Footswitch' });
}

async function fakeMidi(page: Page) {
	await page.addInitScript(() => {
		const input = {
			id: 'fake-pedal',
			name: 'Fake Pedal',
			state: 'connected',
			onmidimessage: null as ((e: { data: Uint8Array }) => void) | null
		};
		const access = {
			inputs: new Map([[input.id, input]]),
			outputs: new Map(),
			addEventListener() {}
		};
		(navigator as unknown as { requestMIDIAccess: () => Promise<unknown> }).requestMIDIAccess =
			async () => access;
		(window as unknown as { fakeMidi: (bytes: number[]) => void }).fakeMidi = (bytes) =>
			input.onmidimessage?.({ data: new Uint8Array(bytes) });
	});
}

const sendMidi = (page: Page, bytes: number[]) =>
	page.evaluate(
		(b) => (window as unknown as { fakeMidi: (bytes: number[]) => void }).fakeMidi(b),
		bytes
	);

test.describe('Footswitch', () => {
	test('a page turner is learned in Settings and runs the metronome on a shed screen', async ({
		page,
		testUser
	}) => {
		const song = await createSong(page, testUser.id, { title: 'Pedal Song' });
		try {
			await createSongAudio(song.id, { label: 'Full mix' });
			await page.goto('/settings');
			const settings = footswitch(page);
			await expect(settings.getByTestId('footswitch-playPause')).toHaveText('Page Down');
			await expect(settings.getByTestId('footswitch-rewind')).toHaveText('Page Up');

			// Escape leaves a binding as it was
			await settings.getByRole('button', { name: 'Learn Tuner' }).click();
			await expect(settings.getByTestId('footswitch-toggleTuner')).toHaveText('Press the pedal…');
			await page.keyboard.press('Escape');
			await expect(settings.getByTestId('footswitch-toggleTuner')).toHaveText('Not set');

			// A keyboard user can reach Cancel: Enter on it cancels, rather than being bound
			await settings.getByRole('button', { name: 'Learn Tuner' }).click();
			await settings.getByRole('button', { name: 'Stop learning Tuner' }).focus();
			await page.keyboard.press('Enter');
			await expect(settings.getByTestId('footswitch-toggleTuner')).toHaveText('Not set');
			await expect(settings.getByRole('button', { name: 'Learn Tuner' })).toBeVisible();

			// One pedal does one thing: Page Down moves from Start / stop to the metronome
			await settings.getByRole('button', { name: 'Learn Metronome' }).click();
			await page.keyboard.press('PageDown');
			await expect(settings.getByTestId('footswitch-toggleMetronome')).toHaveText('Page Down');
			await expect(settings.getByTestId('footswitch-playPause')).toHaveText('Not set');

			// The lamp hears a bound press, even here where there's nothing for it to do
			await page.locator('body').click({ position: { x: 1, y: 1 } });
			await page.keyboard.press('PageDown');
			await expect(settings.getByTestId('footswitch-heard')).toHaveText('Heard: Metronome');

			// Kept in this browser
			await page.reload();
			await expect(footswitch(page).getByTestId('footswitch-toggleMetronome')).toHaveText(
				'Page Down'
			);

			await page.goto(`/songs/${song.id}/practice`);
			const metronome = page.getByRole('region', { name: 'Metronome' });
			const toggle = metronome.getByRole('button', { name: /metronome/ });
			await page.getByRole('heading', { name: 'Pedal Song' }).click();
			await page.keyboard.press('PageDown');
			await expect(toggle).toHaveAttribute('aria-pressed', 'true');

			// A focused knob takes Page Down for itself; a bound pedal still wins
			const tempo = metronome.getByRole('slider', { name: 'Tempo' });
			await tempo.focus();
			const before = await tempo.getAttribute('aria-valuenow');
			await page.keyboard.press('PageDown');
			await expect(toggle).toHaveAttribute('aria-pressed', 'false');
			await expect(tempo).toHaveAttribute('aria-valuenow', before!);

			// Typing is never a pedal
			await page.getByRole('button', { name: 'Learning', exact: true }).click();
			const notes = page.getByRole('textbox', { name: 'Note to self' });
			await notes.click();
			await page.keyboard.press('PageDown');
			await expect(toggle).toHaveAttribute('aria-pressed', 'false');
		} finally {
			await cleanupSongAudio(song.id);
			await safeDelete('songs', song.id);
		}
	});

	test('Page Down starts the track, and Page Up goes back to the top', async ({
		page,
		testUser
	}) => {
		// The fixture's audio is a second long, so the transport's own state flickers.
		// What's asserted is that the pedals reach the player: each one starts the media.
		await page.addInitScript(() => {
			const w = window as unknown as { playCalls: number };
			w.playCalls = 0;
			const play = HTMLMediaElement.prototype.play;
			HTMLMediaElement.prototype.play = function () {
				w.playCalls++;
				return play.call(this);
			};
		});
		const playCalls = () =>
			page.evaluate(() => (window as unknown as { playCalls: number }).playCalls);
		const song = await createSong(page, testUser.id, { title: 'Turner Song' });
		try {
			await createSongAudio(song.id, { label: 'Full mix' });
			await page.goto(`/songs/${song.id}/practice`);
			await expect(page.getByRole('slider', { name: 'Seek' })).toBeVisible();
			await page.getByRole('heading', { name: 'Turner Song' }).click();
			expect(await playCalls()).toBe(0);

			await page.keyboard.press('PageDown');
			await expect.poll(playCalls).toBeGreaterThanOrEqual(1);
			await page.keyboard.press('PageDown');
			const afterStop = await playCalls();
			await page.keyboard.press('PageUp');
			await expect.poll(playCalls).toBeGreaterThan(afterStop);
		} finally {
			await cleanupSongAudio(song.id);
			await safeDelete('songs', song.id);
		}
	});

	test('a MIDI pedal is learned, told apart from its release, and runs the tuner anywhere', async ({
		page
	}) => {
		await fakeMidi(page);
		await page.goto('/settings');
		const settings = footswitch(page);
		// Binding a key never asks for MIDI: a MIDI pedal is asked for on its own
		await settings.getByRole('button', { name: 'Learn Tuner' }).click();
		await page.keyboard.press('Escape');
		await expect(settings).toContainText('A MIDI pedal needs the browser’s say-so first');
		await settings.getByRole('button', { name: 'Use a MIDI pedal' }).click();
		await expect(settings).toContainText('MIDI: Fake Pedal');

		await settings.getByRole('button', { name: 'Learn Tuner' }).click();
		// A momentary pedal: press, then release
		await sendMidi(page, [0xb0, 64, 127]);
		await sendMidi(page, [0xb0, 64, 0]);
		await expect(settings.getByTestId('footswitch-toggleTuner')).toHaveText('MIDI CC 64 · ch 1');
		await expect(settings.getByTestId('footswitch-heard')).toHaveText(
			'Press a bound pedal to test it'
		);

		// MIDI is asked for again on the next page, because a MIDI pedal is bound
		await page.goto('/rig');
		const board = page.getByRole('region', { name: 'Rig', exact: true });
		const input = board.getByRole('combobox', { name: 'Input', exact: true });
		await expect(input).toBeVisible();
		await input.selectOption(
			(await input.locator('option:not([disabled])').first().getAttribute('value'))!
		);
		const tuner = board.getByRole('group', { name: 'Tuner', exact: true }).getByRole('button', {
			name: 'Tuner'
		});

		await sendMidi(page, [0xb0, 64, 127]);
		await expect(tuner).toHaveAttribute('aria-pressed', 'true');
		// The release is not another press
		await sendMidi(page, [0xb0, 64, 0]);
		await expect(tuner).toHaveAttribute('aria-pressed', 'true');
		await sendMidi(page, [0xb0, 64, 127]);
		await expect(tuner).toHaveAttribute('aria-pressed', 'false');
		await sendMidi(page, [0xb0, 64, 0]);

		// Another controller, or another channel, is another pedal
		await sendMidi(page, [0xb0, 65, 127]);
		await sendMidi(page, [0xb1, 64, 127]);
		await expect(tuner).toHaveAttribute('aria-pressed', 'false');
	});
});
