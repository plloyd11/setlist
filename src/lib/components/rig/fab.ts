/** Shared class strings for the Rig page's window: see The Rig Window in DESIGN.md */

/** The small capital label under a knob or over a unit */
export const fabLabel = 'text-label font-semibold tracking-[0.09em] uppercase';

/** A round-ended button in the bar across the top. It needs a tone: idle, or lit its own way. */
export const fabPill =
	'focus-live flex h-7 min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 disabled:opacity-50';
export const fabPillIdle =
	'border-white/10 bg-white/6 text-fab-text hover:bg-white/10 disabled:hover:bg-white/6';

/** A round button with one symbol on it */
export const fabIcon =
	'focus-live flex shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-fab-soft transition-colors duration-150 hover:bg-white/10 hover:text-fab-text disabled:opacity-40 disabled:hover:bg-white/5 disabled:hover:text-fab-soft';

export const fabSelect =
	'focus-live min-h-9 w-full min-w-0 rounded-lg border border-white/10 bg-fab-module px-2 text-sm text-fab-text';
