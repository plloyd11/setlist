/**
 * A color token's value as the page has it now, for drawing that CSS can't reach
 * (wavesurfer, a canvas). The theme is a class on the root, so read it when drawing
 * starts, not once for good.
 */
export function themeColor(name: string, fallback: string): string {
	const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return value || fallback;
}
