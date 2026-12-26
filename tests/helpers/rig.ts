import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures';

/**
 * Driving the Rig page's window. Its input, saved rigs and files each open from a button,
 * and the button's name says what's chosen ("Cab IR: V30 SM57"), so that's what to assert.
 */
export function rigWindow(page: Page): Locator {
	return page.getByRole('region', { name: 'Rig', exact: true });
}

/** Opens the input menu and picks the first interface, leaving the menu closed */
export async function chooseRigInput(page: Page) {
	const rig = rigWindow(page);
	await rig.getByRole('button', { name: /^(Choose an input|Input: )/ }).click();
	const input = rig.getByRole('combobox', { name: 'Input', exact: true });
	const deviceId = await input.locator('option:not([disabled])').first().getAttribute('value');
	expect(deviceId).toBeTruthy();
	await input.selectOption(deviceId!);
	await page.keyboard.press('Escape');
	await expect(input).toBeHidden();
}

type FileSlot = 'Cab IR' | 'Second IR' | 'Amp model' | 'Pedal';

/** The button that shows, and changes, what's in one of the rig's slots */
export function rigFile(page: Page, slot: FileSlot): Locator {
	return rigWindow(page).getByRole('button', { name: new RegExp(`^${slot}: `) });
}

/** Picks a file already in the library, by name; choosing one closes the menu */
export async function pickRigFile(page: Page, slot: FileSlot, name: string) {
	await rigFile(page, slot).click();
	const choices = rigWindow(page).getByRole('list', { name: `${slot} choices` });
	await choices.getByRole('button', { name, exact: true }).click();
	await expect(choices).toBeHidden();
}

/** Opens the saved rigs. A dialog closes them, as does using anything else on the page. */
export async function openSavedRigs(page: Page): Promise<Locator> {
	const saved = page.getByRole('region', { name: 'Saved rigs' });
	if (!(await saved.isVisible())) {
		await rigWindow(page)
			.getByRole('button', { name: /^Saved rigs: / })
			.click();
	}
	await expect(saved).toBeVisible();
	return saved;
}
