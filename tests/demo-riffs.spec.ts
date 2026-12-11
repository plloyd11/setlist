/**
 * The riff deck on a demo: a bandmate adds a riff, the deck deals it out beside the
 * demo, feedback follows whichever card is on, and the band hears about it.
 *
 * REQUIRES migration 20261210180000_create_track_riffs.sql.
 */
import { test, expect } from './fixtures';
import { cleanupTrackAudio, safeDelete } from './helpers/cleanup';
import { createBand, createTrackData } from './helpers/factories';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

const FIXTURE = 'tests/fixtures/sample.wav';

async function nameUser(userId: string, displayName: string) {
	const { error } = await adminClient
		.from('profiles')
		.upsert({ id: userId, display_name: displayName });
	if (error) throw new Error(`Could not name the test user: ${error.message}`);
}

test.describe('Riff deck', () => {
	test('a bandmate adds a riff, and the deck flips between it and the demo', async ({
		page,
		browser,
		testUser
	}) => {
		const stamp = Date.now();
		const band = await createBand(page, testUser.id);
		const track = await createTrackData(band.id, testUser.id);
		const userB = await createSecondUser(browser);
		try {
			await adminClient
				.from('band_members')
				.insert({ band_id: band.id, user_id: userB.user.id, role: 'member' });
			await nameUser(userB.user.id, `Numba ${stamp}`);

			// B adds a riff from a file. The demo is the only card until then.
			await userB.page.goto(`/bands/${band.id}/demos/${track.id}`);
			const deck = userB.page.getByRole('region', { name: 'Riffs' });
			await expect(deck.getByTestId('deck-card')).toHaveCount(1);
			await expect(deck).toContainText('None yet');
			await userB.page.getByRole('button', { name: '+ Riff' }).click();
			const adding = userB.page.getByRole('region', { name: 'Add a riff' });
			await adding.getByRole('button', { name: 'Upload a file' }).click();
			await adding.locator('input[type="file"]').setInputFiles(FIXTURE);
			await adding.getByLabel('Riff name').fill('Chorus idea');
			await adding.getByRole('button', { name: 'Add riff' }).click();

			// It's on: the deck has two cards, and the console says whose it is
			await expect(userB.page).toHaveURL(/riff=/, { timeout: 20_000 });
			await expect(deck.getByTestId('deck-card')).toHaveCount(2);
			const onAir = userB.page.getByTestId('on-air');
			await expect(onAir).toContainText('Chorus idea');
			await expect(onAir).toContainText(`played by Numba ${stamp}`);
			await expect(deck.getByRole('link', { name: /Chorus idea/ })).toHaveAttribute(
				'aria-current',
				'true'
			);

			// Feedback is on the riff
			await expect(userB.page.getByRole('button', { name: 'Play' })).toBeEnabled({
				timeout: 10_000
			});
			const field = userB.page.getByRole('textbox', { name: 'Feedback' });
			await field.fill('Try it slower');
			await userB.page.getByRole('button', { name: 'Comment', exact: true }).click();
			await expect(userB.page.getByText('Try it slower')).toBeVisible();

			// Back to the demo: its own feedback, and the riff's card counts what was said
			await deck.getByRole('link', { name: 'Previous card' }).click();
			await expect(onAir).toContainText('uploaded by');
			await expect(onAir).toContainText('v1');
			await expect(userB.page.getByText('Try it slower')).toHaveCount(0);
			await expect(deck.getByRole('link', { name: /Chorus idea/ })).toContainText(/1\s*comment/);

			// The owner hears about the riff, and the comment on it, and each goes there
			await page.goto(`/bands/${band.id}/notifications`);
			const news = page.getByRole('link', { name: /added a riff to/ });
			await expect(news).toContainText(track.title);
			await expect(news).toContainText('Chorus idea');
			const commented = page.getByRole('link', { name: /commented on/ });
			await expect(commented).toContainText('Try it slower');
			await commented.click();
			await expect(page).toHaveURL(/riff=.*comment=/);
			await expect(page.getByTestId('on-air')).toContainText('Chorus idea');
			await expect(page.getByText('Try it slower')).toBeVisible();

			// The band owner can rename any riff
			await page.getByRole('button', { name: 'Rename Chorus idea' }).click();
			const name = page.getByLabel('Name for Chorus idea');
			await name.fill('Chorus, slower');
			await name.press('Enter');
			await expect(page.getByTestId('on-air')).toContainText('Chorus, slower');

			// The demos list says it has a riff
			await page.goto(`/bands/${band.id}/demos`);
			await expect(page.getByRole('link', { name: new RegExp(track.title) })).toContainText(
				'1 riff'
			);

			// B can't remove the owner's demo, but can remove their own riff
			await userB.page.goto(`/bands/${band.id}/demos/${track.id}`);
			await deck.getByRole('link', { name: /Chorus, slower/ }).click();
			await userB.page.getByRole('button', { name: 'Remove Chorus, slower' }).click();
			await userB.page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
			await expect(deck.getByTestId('deck-card')).toHaveCount(1);
			await expect(userB.page).toHaveURL(/version=1/);
		} finally {
			await userB.cleanup();
			await cleanupTrackAudio(band.id);
			await safeDelete('bands', band.id);
		}
	});
});
