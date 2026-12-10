/**
 * Which release this browser has seen the notes for, so the rail can say there's a new
 * one. Per browser, like the footswitch: no migration, and nothing to sync.
 */
import { browser } from '$app/env';
import { CURRENT_RELEASE, compareVersions } from '#lib/utils/releases.js';

const KEY = 'whats-new:seen:v1';

class WhatsNew {
	/** The last version whose notes were opened here; undefined until it's been read */
	seen = $state<string | null | undefined>(undefined);

	/** A release this browser hasn't opened the notes for, including the first one ever */
	get unseen(): boolean {
		if (this.seen === undefined) return false;
		return this.seen === null || compareVersions(CURRENT_RELEASE.version, this.seen) > 0;
	}

	/** From the app layout. Safe to call again. */
	connect() {
		if (!browser || this.seen !== undefined) return;
		try {
			this.seen = localStorage.getItem(KEY);
		} catch {
			// Blocked storage: don't nag about notes there's no way to mark read
			this.seen = CURRENT_RELEASE.version;
		}
	}

	/** Opening the notes reads them. Gives back what was seen before, for "new to you". */
	markSeen(): string | null {
		this.connect();
		const before = this.seen ?? null;
		this.seen = CURRENT_RELEASE.version;
		try {
			localStorage.setItem(KEY, CURRENT_RELEASE.version);
		} catch {
			// Blocked storage: it still holds for this visit
		}
		return before;
	}

	/** Another tab opened the notes */
	sync(key: string | null) {
		if (key === KEY || key === null) {
			this.seen = undefined;
			this.connect();
		}
	}
}

export const whatsNew = new WhatsNew();
