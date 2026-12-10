/**
 * What's new: the release notes page, the rail's dot for a release not yet read, and
 * the version line in Settings. Reads the real list, so a new release needs no edit here.
 */
import { test, expect } from './fixtures';
import { RELEASES } from '../src/lib/releases';

const SEEN_KEY = 'whats-new:seen:v1';
const [latest, previous] = RELEASES;

test.describe("What's new", () => {
	test('lists every release newest first, and reading it clears the dot', async ({ page }) => {
		await page.goto('/dashboard');
		const rail = page.getByRole('navigation', { name: 'Main' });
		// Nobody has opened the notes in this browser yet
		await expect(page.getByTestId('whats-new-dot')).toBeVisible();

		await rail.getByRole('link', { name: /^What's new/ }).click();
		await expect(page).toHaveURL(/\/whats-new$/);
		await expect(page.getByRole('heading', { level: 1, name: "What's new" })).toBeVisible();

		const releases = page.getByTestId('release');
		await expect(releases).toHaveCount(RELEASES.length);
		await expect(releases.first()).toContainText(latest.version);
		await expect(releases.first()).toContainText(latest.title);
		await expect(releases.first()).toContainText('Latest');
		await expect(releases.nth(1)).not.toContainText('Latest');
		// A first look marks nothing new to you: it would be all of them
		await expect(page.getByText('New to you')).toHaveCount(0);

		await expect(page.getByTestId('whats-new-dot')).toHaveCount(0);
		await page.goto('/dashboard');
		await expect(page.getByTestId('whats-new-dot')).toHaveCount(0);
	});

	test('a release out since the last read is marked new to you', async ({ page }) => {
		await page.goto('/dashboard');
		await page.evaluate(
			([key, version]) => localStorage.setItem(key, version),
			[SEEN_KEY, previous.version]
		);
		await page.goto('/dashboard');
		await expect(page.getByTestId('whats-new-dot')).toBeVisible();

		await page.goto('/whats-new');
		const releases = page.getByTestId('release');
		await expect(releases.first()).toContainText('New to you');
		await expect(releases.nth(1)).not.toContainText('New to you');
		expect(await page.evaluate((key) => localStorage.getItem(key), SEEN_KEY)).toBe(latest.version);
	});

	test('the versions list jumps to a release', async ({ page }) => {
		const oldest = RELEASES[RELEASES.length - 1];
		await page.goto('/whats-new');
		await page
			.getByRole('complementary', { name: 'Versions' })
			.getByRole('link', { name: new RegExp(`^${oldest.version.replaceAll('.', '\\.')}`) })
			.click();
		await expect(page).toHaveURL(new RegExp(`#v${oldest.version.replaceAll('.', '\\.')}$`));
		await expect(page.getByRole('heading', { level: 2, name: oldest.title })).toBeInViewport();
	});

	test('Settings says which version this is and links to the notes', async ({ page }) => {
		await page.goto('/settings');
		await expect(page.getByText(`Setlist ${latest.version}, out`)).toBeVisible();
		await page.getByRole('link', { name: "See what's new" }).click();
		await expect(page).toHaveURL(/\/whats-new$/);
	});
});
