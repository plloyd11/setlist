import type { BandEvent, BandEventKind } from '#lib/types/database.js';

/** An event as the calendar page loads it, with its setlist's name when it has one */
export type CalendarEvent = BandEvent & { setlistName: string | null };

export interface CalendarMember {
	id: string;
	name: string;
	logoUrl: string | null;
	isMe: boolean;
}

/** A band set with a gig date that no calendar entry has taken on */
export interface SetlistGig {
	id: string;
	name: string;
	date: string;
	venue: string | null;
}

/** A band set as the event form offers it */
export interface SetlistChoice {
	id: string;
	name: string;
	venue: string | null;
	/** The gig it's on already, if any */
	attachedTo: string | null;
}

/** Posts to one of the page's actions: null when it worked, else what went wrong */
export type PostAction = (action: string, fields: Record<string, string>) => Promise<string | null>;

/**
 * Chips by kind. A gig is the night itself, so it takes the copper chip; a practice is
 * the steel one; anything else is an outline. Status colors and Limelight stay out.
 */
export const KIND_CHIPS: Record<BandEventKind, string> = {
	gig: 'bg-accent-100 text-accent-800 dark:bg-accent-900/40 dark:text-accent-200',
	practice: 'bg-surface-200 text-surface-800 dark:bg-surface-700 dark:text-surface-100',
	other: 'border border-surface-300 text-surface-700 dark:border-surface-600 dark:text-surface-200'
};

/** A dot per event on a phone, where a cell has no room for a chip */
export const KIND_DOTS: Record<BandEventKind, string> = {
	gig: 'bg-accent-500 dark:bg-accent-300',
	practice: 'bg-surface-500 dark:bg-surface-300',
	other: 'border border-surface-500 dark:border-surface-300'
};

/** Who's out, as a list a sentence can hold: "Sam", "Sam and Jo", "Sam, Jo and Alex" */
export function nameList(names: string[]): string {
	if (names.length <= 1) return names[0] ?? '';
	return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export const initialOf = (name: string): string => name.trim().charAt(0).toUpperCase() || '?';
