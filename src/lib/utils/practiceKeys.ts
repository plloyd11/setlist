export type PracticeAction =
	| 'playPause'
	| 'toggleLoop'
	| 'pinLoopStart'
	| 'pinLoopEnd'
	| 'back'
	| 'forward'
	| 'markSection'
	| 'markClean'
	| 'previousSection'
	| 'nextSection'
	| 'undoSections'
	| 'redoSections'
	| 'zoomIn'
	| 'zoomOut'
	| 'zoomFit'
	| `section${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`
	| 'nextSong'
	| 'previousSong'
	| 'toggleMetronome'
	| 'toggleTuner';

/**
 * Which practice shortcut, if any, a window-level keydown means. Focus usually
 * sits on the last thing clicked (the waveform, a knob, a button), so controls
 * only keep the keys they actually use: sliders claim theirs with
 * preventDefault. Everything else still works, so clicking the waveform and then
 * pressing `[` pins the loop.
 *
 * Space is the transport's wherever focus sits, as in a DAW: a button that was
 * just clicked must not be pressed again by the next Space. Enter still presses a
 * focused button, and the arrows still open a menu. Only typing and an open
 * dialog keep it.
 */
export function practiceShortcut(e: KeyboardEvent): PracticeAction | null {
	if (e.defaultPrevented || e.altKey) return null;
	const target = e.target as Element | null;
	if (target?.closest('input, textarea, [contenteditable], dialog')) return null;
	if (e.key === ' ' && !e.metaKey && !e.ctrlKey) return 'playPause';
	// A menu finds its options by letter and digit
	if (target?.closest('select')) return null;

	// Undo is the only one that takes a modifier. The bail keeps Cmd+[ (browser Back)
	// and friends out of our hands. Ctrl+Y is redo on Windows.
	if (e.metaKey || e.ctrlKey) {
		const key = e.key.toLowerCase();
		if (key === 'z') return e.shiftKey ? 'redoSections' : 'undoSections';
		return key === 'y' && e.ctrlKey && !e.metaKey ? 'redoSections' : null;
	}

	switch (e.key) {
		case 'l':
		case 'L':
			return 'toggleLoop';
		case '[':
			return 'pinLoopStart';
		case ']':
			return 'pinLoopEnd';
		case 'ArrowLeft':
			return 'back';
		case 'ArrowRight':
			return 'forward';
		case 's':
		case 'S':
			return 'markSection';
		case 'c':
		case 'C':
			return 'markClean';
		case ',':
			return 'previousSection';
		case '.':
			return 'nextSection';
		case '+':
		case '=':
			return 'zoomIn';
		case '-':
		case '_':
			return 'zoomOut';
		case '0':
			return 'zoomFit';
		case '1':
		case '2':
		case '3':
		case '4':
		case '5':
		case '6':
		case '7':
		case '8':
		case '9':
			return `section${e.key}`;
		case 'n':
		case 'N':
			return 'nextSong';
		case 'p':
		case 'P':
			return 'previousSong';
		case 'm':
		case 'M':
			return 'toggleMetronome';
		case 't':
		case 'T':
			return 'toggleTuner';
		default:
			return null;
	}
}
