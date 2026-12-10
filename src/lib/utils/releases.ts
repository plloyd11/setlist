import { RELEASES, type Release } from '#lib/releases.js';
import { parseGigDate } from './gigDate.js';

/** The release the app is on: the newest one */
export const CURRENT_RELEASE: Release = RELEASES[0];

/** [major, minor, patch], or null for anything that isn't MAJOR.MINOR.PATCH */
export function parseVersion(version: string): [number, number, number] | null {
	const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Negative when a is older, positive when it's newer, 0 when they're the same */
export function compareVersions(a: string, b: string): number {
	const x = parseVersion(a) ?? [0, 0, 0];
	const y = parseVersion(b) ?? [0, 0, 0];
	return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/**
 * The releases out since `seen`, newest first. Nothing for someone who's never looked:
 * everything would be new to them, which says nothing.
 */
export function releasesSince(seen: string | null, releases = RELEASES): Release[] {
	if (!seen || !parseVersion(seen)) return [];
	return releases.filter((release) => compareVersions(release.version, seen) > 0);
}

/** "9 December 2026", read as a plain date so it can't shift by a day */
export function formatReleaseDate(date: string): string {
	return parseGigDate(date).toLocaleDateString(undefined, {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});
}

export const CHANGE_GROUPS = [
	{ key: 'new', label: 'New' },
	{ key: 'improved', label: 'Improved' },
	{ key: 'fixed', label: 'Fixed' }
] as const;

/** A release's changes in the order they're read, leaving out the empty groups */
export function changeGroups(release: Release) {
	return CHANGE_GROUPS.map((group) => ({ ...group, items: release[group.key] ?? [] })).filter(
		(group) => group.items.length > 0
	);
}
