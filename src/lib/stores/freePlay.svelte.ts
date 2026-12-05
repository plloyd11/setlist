import { freeTimerKey, loadFreeTimer, saveFreeTimer, type FreeTimer } from '#lib/utils/freePlay.js';

/**
 * The free play timer, for the whole app. The panel on Practice's Today runs it, and
 * away from there a chip at the top of the page shows it, so time away from the screen
 * stays in sight while the musician moves around. Either way it's the one timer in
 * localStorage, and a start or stop in another tab comes in through the storage event.
 */
class FreePlayStore {
	timer = $state<FreeTimer | null>(null);
	/** Free play panels on screen: the chip stays out of the way while one is */
	panels = $state(0);
	#userId: string | null = null;

	/** Whose timer it is. Safe to call again: the same account is already loaded. */
	connect(userId: string | null) {
		if (userId === this.#userId) return;
		this.#userId = userId;
		this.timer = userId ? loadFreeTimer(userId) : null;
	}

	set(next: FreeTimer | null) {
		this.timer = next;
		if (this.#userId) saveFreeTimer(this.#userId, next);
	}

	/** Storage changed in another tab; a null key means all of it was cleared */
	sync(key: string | null) {
		if (!this.#userId) return;
		if (key === null || key === freeTimerKey(this.#userId)) {
			this.timer = loadFreeTimer(this.#userId);
		}
	}
}

export const freePlay = new FreePlayStore();
