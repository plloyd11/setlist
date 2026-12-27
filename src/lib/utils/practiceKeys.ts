export type PracticeAction =
	| 'playPause'
	| 'toggleLoop'
	| 'pinLoopStart'
	| 'pinLoopEnd'
	| 'back'
	| 'forward'
	| 'markSection'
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
 * preventDefault, and buttons and links own Space and Enter. Everything else
 * still works, so clicking the waveform and then pressing `[` pins the loop.
 */
export function practiceShortcut(e: KeyboardEvent): PracticeAction | null {
	if (e.defaultPrevented || e.altKey) return null;
	const target = e.target as Element | null;
	if (target?.closest('input, textarea, select, [contenteditable], dialog')) return null;

	// Undo is the only one that takes a modifier. The bail keeps Cmd+[ (browser Back)
	// and friends out of our hands. Ctrl+Y is redo on Windows.
	if (e.metaKey || e.ctrlKey) {
		const key = e.key.toLowerCase();
		if (key === 'z') return e.shiftKey ? 'redoSections' : 'undoSections';
		return key === 'y' && e.ctrlKey && !e.metaKey ? 'redoSections' : null;
	}

	switch (e.key) {
		case ' ':
			return target?.closest('button, a') ? null : 'playPause';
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
