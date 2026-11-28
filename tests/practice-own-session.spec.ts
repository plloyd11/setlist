import { test, expect } from './fixtures';
import { createSong } from './helpers/factories';
import { createSecondUser } from './helpers/multi-user';
import { adminClient } from './helpers/supabase-admin';

test.describe('Your own session', () => {
	test('is built from warm-ups, techniques and songs, kept, and run in your order', async ({
		browser
	}) => {
		// Their own account, so the catalog holds exactly what's made here
		const user = await createSecondUser(browser);
		const { page } = user;
		try {
			// With nothing to suggest, a session can still be built
			await page.goto('/practice');
			await expect(page.getByText('Nothing planned yet')).toBeVisible();
			await page.getByRole('button', { name: 'Build your own session' }).click();

			await adminClient
				.from('exercises')
				.insert({ user_id: user.user.id, title: 'Spider walk', target_seconds: 240 });
			await adminClient.from('skills').insert({ user_id: user.user.id, title: 'Sweep picking' });
			await createSong(page, user.user.id, { title: 'Iron Teeth' });
			await createSong(page, user.user.id, { title: 'Great Filter' });
			// The choice was kept, so coming back lands in the builder
			await page.goto('/practice');

			const today = page.getByRole('region', { name: "Today's session" });
			await expect(today.getByText('Nothing in it yet')).toBeVisible();
			await expect(today.getByRole('button', { name: 'Start session' })).toHaveCount(0);

			// The search offers all three kinds, and says which each is
			const add = today.getByRole('combobox', { name: 'Add a warm-up, technique or song' });
			await add.click();
			await expect(today.getByRole('option')).toHaveCount(4);
			await expect(today.getByRole('option', { name: 'Spider walk' })).toContainText('Warm-up');
			await expect(today.getByRole('option', { name: 'Sweep picking' })).toContainText('Technique');

			await add.fill('iron');
			await add.press('Enter');
			await add.fill('sweep');
			await today.getByRole('option', { name: 'Sweep picking' }).click();
			await add.fill('spider');
			await add.press('Enter');

			// What's in is no longer on offer
			await add.fill('');
			await expect(today.getByRole('option')).toHaveCount(1);
			await add.press('Escape');

			// A warm-up comes in at its own length; the rest get a default to change
			const rows = today.getByRole('listitem');
			await expect(rows).toHaveCount(3);
			await expect(today.getByLabel('Minutes on Spider walk')).toHaveValue('4');
			await today.getByLabel('Minutes on Iron Teeth').fill('20');
			await today.getByLabel('Minutes on Iron Teeth').blur();

			// Order is yours: warm-up to the top
			await today.getByRole('button', { name: 'Move Spider walk up' }).click();
			await today.getByRole('button', { name: 'Move Spider walk up' }).click();
			await expect(today.getByRole('button', { name: 'Move Spider walk up' })).toBeDisabled();
			await expect(rows.nth(0)).toContainText('Spider walk');
			await expect(rows.nth(1)).toContainText('Iron Teeth');
			await expect(rows.nth(2)).toContainText('Sweep picking');

			// 4 + 20 + 10
			await expect(today.getByText('34m', { exact: true })).toBeVisible();
			await today.getByRole('button', { name: 'Done' }).click();

			// It's still there after a reload, as the session Today runs
			await page.reload();
			await expect(today.getByRole('button', { name: 'My own' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(today.getByRole('listitem')).toHaveCount(3);
			await expect(today.getByRole('listitem').nth(1)).toContainText('20m');

			await today.getByRole('button', { name: 'Start session' }).click();
			await expect(page.getByRole('heading', { name: 'Spider walk' })).toBeVisible();
			const session = page.getByRole('navigation', { name: 'Practice session' });
			await expect(session).toContainText('1 of 3');
			await session.getByRole('link', { name: /Next: Iron Teeth/ }).click();
			await expect(page.getByRole('heading', { name: 'Iron Teeth' })).toBeVisible();
			await session.getByRole('link', { name: /Next: Sweep picking/ }).click();
			await expect(page.getByRole('heading', { name: 'Sweep picking' })).toBeVisible();

			// A step can be taken out again
			await page.goto('/practice');
			await today.getByRole('button', { name: 'Edit session' }).click();
			await today.getByRole('button', { name: 'Remove Sweep picking' }).click();
			await expect(today.getByRole('listitem')).toHaveCount(2);
		} finally {
			await user.cleanup();
		}
	});

	test('can start from the suggestion, and gives way to it again', async ({ browser }) => {
		const user = await createSecondUser(browser);
		const { page } = user;
		try {
			await adminClient
				.from('exercises')
				.insert({ user_id: user.user.id, title: 'Warm hands', routine_position: 0 });
			const song = await createSong(page, user.user.id, { title: 'Hard Bridge' });
			const gone = await createSong(page, user.user.id, { title: 'About To Go' });
			await adminClient.from('song_practice').insert([
				{ user_id: user.user.id, song_id: song.id, status: 'needs_work' },
				{ user_id: user.user.id, song_id: gone.id, status: 'learning' }
			]);

			await page.goto('/practice');
			const today = page.getByRole('region', { name: "Today's session" });
			await expect(today.getByRole('listitem')).toHaveCount(3);

			await today.getByRole('button', { name: 'My own' }).click();
			await today.getByRole('button', { name: 'Start from the suggestion' }).click();
			await expect(today.getByRole('listitem')).toHaveCount(3);
			await expect(today.getByLabel('Minutes on Hard Bridge')).toBeVisible();
			await today.getByRole('button', { name: 'Done' }).click();
			// Yours has no length to fit, so the picker goes
			await expect(today.getByText('How many minutes do you have?')).toHaveCount(0);

			// A song deleted since drops out of it, instead of leading nowhere
			await adminClient.from('songs').delete().eq('id', gone.id);
			await page.reload();
			await expect(today.getByRole('listitem')).toHaveCount(2);
			await expect(today).not.toContainText('About To Go');

			// The suggestion is one press away, and yours is kept for next time
			await today.getByRole('button', { name: 'Suggested' }).click();
			await expect(today.getByText('How many minutes do you have?')).toBeVisible();
			await today.getByRole('button', { name: 'My own' }).click();
			await expect(today.getByRole('listitem')).toHaveCount(2);
		} finally {
			await user.cleanup();
		}
	});
});
