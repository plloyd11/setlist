/**
 * Every release of Setlist, newest first. The What's new page draws these, and the
 * newest is the version the app says it's on.
 *
 * To ship a release: add it at the top, give package.json the same version, commit
 * both together, then `pnpm release` to tag it. `pnpm check:releases` (also run in CI)
 * fails if the two disagree or the list is out of order.
 *
 * Numbering: a patch (2.8.1) only fixes things, a minor (2.9.0) adds something, and a
 * major (3.0.0) changes what Setlist is, as Practice did at 2.0.
 *
 * Write for the band, not for us: what they can do now, in their words. No table
 * names, no refactors, nothing nobody would notice. Keep this file plain data with no
 * imports: the release script loads it straight into Node.
 */

export interface Release {
	/** MAJOR.MINOR.PATCH */
	version: string;
	/** The day it went live, as a plain date (YYYY-MM-DD) */
	date: string;
	/** A few words that name it */
	title: string;
	/** A sentence or two: the release at a glance */
	summary?: string;
	new?: string[];
	improved?: string[];
	fixed?: string[];
}

export const RELEASES: Release[] = [
	{
		version: '2.11.0',
		date: '2026-12-28',
		title: 'Know which sections need work',
		summary:
			'Once a song is mapped, the space under the big waveform shows how fast you can play each section, and what to remember when you get there. And Space finally does one thing.',
		new: [
			"A board of your sections under Practice's big waveform. Each one has a row of speeds: press a speed and that section loops at it.",
			"Clean marks a speed you've got down, with the button, the C key or a footswitch. The short rows are what's left to work on, and you can see when you last looped each section.",
			'Notes on sections. Write "pickup on the and of 4" on one and it shows large while that section plays, so you can read it with a guitar on.'
		],
		fixed: [
			'Space always starts and stops the song in Practice. It used to press whatever you clicked last, so it could turn on Loop or Pre-roll instead.'
		]
	},
	{
		version: '2.10.0',
		date: '2026-12-27',
		title: 'Sections you can fix',
		summary:
			"Mapping a song in Practice is a lot more forgiving. Add a section between two others, join two you didn't mean to split, and undo anything you didn't mean to do.",
		new: [
			'Undo for sections: Cmd+Z (Ctrl+Z on Windows) or the arrow over the section list takes back a mark, a trim, a rename, a delete, any of it. Add Shift to redo.',
			'Add a section in between. Drag a loop over the part you missed, hit Save loop, and Make room trims the sections around it to fit. Lay over still keeps it on top, for a lick inside a verse.',
			'A hole in the map has a + that fills it with a section.',
			"Join with next, under a section's pencil, turns two sections back into one."
		],
		improved: [
			"Sections you haven't named are numbered in order, so adding one in the middle no longer leaves the list reading 1, 4, 2.",
			'Zoom in on the waveform and look somewhere else while the song plays: it stays where you put it, instead of snapping back to the playhead.'
		],
		fixed: [
			'The zoomed-in waveform no longer flickers while it plays. It holds still, the playhead moves across it, and it turns the page at the edge.'
		]
	},
	{
		version: '2.9.0',
		date: '2026-12-10',
		title: 'Riffs on every demo, and songwriting time',
		summary:
			'Ideas draws your take as you play it and lets you crop it to the good bit. Every demo has a deck of riffs now, so the whole band can throw ideas at a song and flip through them. And writing counts: songwriting is its own kind of practice time.',
		new: [
			"A riff deck on every demo. Anyone in the band can add a riff (a chorus idea, another intro, an answer to someone else's) and flip between it and the demo like cards. Each riff has its own comments, and the band hears when one's added.",
			"Record a riff right on a demo's page, from the rig or a mic, crop it and name it, and it's in the deck.",
			'Ideas can send a take onto a demo as a riff, as well as up as a new demo.',
			'Watch the take draw itself while you record, the way a DAW draws a clip.',
			"Crop a take: drag across the part worth keeping, hear it on a loop, then crop to it. Undo crop puts it back if you change your mind before you're done with it.",
			'Songwriting is its own kind of practice time. Time on Ideas counts once you hit Record, free play can be marked as songwriting, and the log shows it in a colour of its own.',
			'Add time by hand on the practice log: a warm-up, a technique, a song or songwriting, on any day up to today, linked to the song or technique it was if you like.'
		],
		fixed: ['Commenting on an older version of a demo no longer jumps you back to the latest one.']
	},
	{
		version: '2.8.0',
		date: '2026-12-09',
		title: 'Gig prep, a tuner and a footswitch',
		summary:
			'Today gets you ready for the next gig, the rig has a tuner, and a page turner or MIDI pedal can run practice with your hands on the guitar. Tabs can follow the recording now too.',
		new: [
			"Today preps for your next gig. From two weeks out, the set's songs lead each session, the shakiest first, then the ones you haven't touched longest. Each is tagged For the gig, with when you last practiced it.",
			"A tuner on the Rig page and in the practice rig panel (T on a practice screen). It mutes your headphones while it's on, like a tuner pedal.",
			'Footswitch: bind a page turner or a MIDI pedal in Settings to start and stop, go back to the top of the loop, step through sections, or switch the metronome, tuner, NAM pedal and monitor.',
			"Tabs follow the recording. Line bar 1 up with the mix, tap a few downbeats, and the tab's cursor follows the waveform at any speed and around the loop. The whole band shares the line-up.",
			"Everyone in the band can add charts and tabs to the band's songs, not just whoever added the song.",
			'Move a personal setlist to a band from its page. Your songs in it are shared with the band on the way.',
			'Version numbers and this page, so you can see what changed and when.'
		],
		improved: [
			'Running a set in Rehearse counts as practice once you press Start rehearsal, and a Mix row balances the track against your rig.',
			'The practice rig panel is slim by default: Level, Monitor and the Tuner, with All controls a tap away.',
			'Pre-roll and Return on stop sit in their own row under the practice knobs.',
			"A new wordmark, with a guitar pick for the S. It's the app icon too."
		],
		fixed: [
			'Renaming an IR while it was still uploading no longer gets undone the next time your rig syncs.'
		]
	},
	{
		version: '2.7.0',
		date: '2026-12-07',
		title: 'Band calendar',
		summary:
			"Each band has a calendar of gigs and practices, and everyone marks the days they can't make, so you can see which nights you can book.",
		new: [
			"Add gigs, practices and anything else to the band's calendar, with times and a place. Anyone in the band can add, move or call one off.",
			"Mark the days you're out. A whole holiday is one go. Days with someone out are struck through, so the clean ones are the nights the whole band can do.",
			'Open dates lists the next nights with nobody out and nothing booked, Fridays and Saturdays to start with.',
			"Put a band setlist on a gig. The set takes the gig's date and venue, so Home and the printed sheet always agree with the calendar.",
			"Subscribe to the band's calendar in Apple, Google or Outlook Calendar with your own private link.",
			'The rest of the band hears about it when a gig or practice is added, moved or called off.',
			"Coming up on Home and on each band's dashboard."
		],
		improved: ["Band members now live at the top of the band's Settings."]
	},
	{
		version: '2.6.0',
		date: '2026-12-05',
		title: 'Pedals, and a timer that follows you',
		new: [
			'NAM mode takes a pedal: put a drive or boost capture in front of the amp, with its own footswitch and Boost.',
			"Master in NAM mode, like the plugin's Output knob, so a guitar plugged straight in can get loud enough.",
			'A Volume knob on takes in Ideas, for listening back. What you send is the take as recorded.'
		],
		improved: [
			'A running free play timer shows on every page, and a stopped one waits there with Log it until you log it.'
		],
		fixed: ['Demo lengths no longer show a fraction of a second.']
	},
	{
		version: '2.5.0',
		date: '2026-11-28',
		title: 'Ideas, mentions and notifications',
		summary:
			"Record a riff and send it to the band, tag bandmates in demo comments, and see what's waiting for you.",
		new: [
			"Ideas: record a riff in the browser, off your rig or a microphone, trim it, and send it to a band's Demos.",
			'Tag a bandmate in a demo comment by typing @, and react to comments with an emoji.',
			"Notifications: a new comment, reply or mention shows as a count on Bands and in each band's Notifications tab. Opening the demo marks it read.",
			"Free play: log practice the app can't see, like an amp in the room, with a timer or by adding the minutes afterwards. Link it to a song or technique and it counts with the rest of that song's time.",
			'Build your own session in Today from your warm-ups, techniques and songs, in your order, with the minutes for each.'
		],
		improved: [
			"A demo's page is one console: the player stays put on wider screens while the comments scroll under it in the order the song plays.",
			"Comments stay as the band's history instead of being resolved away."
		]
	},
	{
		version: '2.4.0',
		date: '2026-11-13',
		title: 'Sections and the practice log',
		new: [
			"Map a song's sections: press S at each change as it plays, loop any section with 1 to 9, and step through them from the transport bar.",
			'A big, zoomable waveform on wider screens.',
			'The practice log is one board at three zooms, week, month and year, stacked by warm-up, technique and song, and held against the same point last time.',
			'Edit a session in the Log to put its minutes right or take something out.',
			'Return on stop sends the playhead back to where you started, the way a DAW does.'
		],
		improved: [
			"The practice clock starts when you press it, not when you open a screen, and anything under a minute isn't logged."
		],
		fixed: ['TuxGuitar repeats with alternate endings play the right number of times.']
	},
	{
		version: '2.3.0',
		date: '2026-11-11',
		title: 'The Rig page, and a stage to walk onto',
		new: [
			'The Rig page lays out the whole chain as a rack, from input to output, with meters that catch clipping and limiting.',
			'Saved rigs: keep a setup under a name and load it in one tap.',
			'A library for your models and IRs. IRs you upload follow your account to your other devices.',
			'Two IRs at once, blended.',
			'A guided tour of the app. Take it again any time from Take the tour.'
		],
		improved: ['A new front page and sign-in, set on a lit stage.']
	},
	{
		version: '2.2.0',
		date: '2026-11-05',
		title: 'The Rig',
		summary:
			'Play your guitar through Setlist while you practice, into the same headphones as the track. No DAW needed.',
		new: [
			'Real amp mode: a head into a load box, through a cab IR.',
			'NAM mode: a guitar plugged straight in, through a Neural Amp Modeler capture.',
			'Browse TONE3000 for amp models and cab IRs without leaving the app.',
			"Rig on shows on every page while you're monitoring, with a switch to turn it off."
		]
	},
	{
		version: '2.1.0',
		date: '2026-11-04',
		title: 'Home, rebuilt around the next gig',
		new: [
			"Home is built around what's next: whether the set fits, a countdown to the gig, and Rehearse, Edit, Print and Share right there. Below it, gigs coming up, recent sets, demo news and what's left to practice."
		],
		improved: [
			'Every page uses the full width of the screen.',
			'The song library is rows with sortable columns.',
			'Every screen shows the same total for a set.'
		],
		fixed: ["Tonight's gig no longer drops off Home in the evening in the Americas."]
	},
	{
		version: '2.0.0',
		date: '2026-11-03',
		title: 'Practice',
		summary:
			'Practice gets its own place in the menu: a session fitted to the time you have, warm-ups, techniques, your songs to work on, and a log of where the time went.',
		new: [
			'Today: say how long you have, from 15 to 90 minutes, and get a session to run step by step: a warm-up, a technique, then songs that need work.',
			'Warm up: a routine of exercises you can reorder and run, each with its own audio, charts and notes.',
			'Techniques: lessons by instrument, your own techniques, drills and a tempo log.',
			"Shed: your songs and your bands' demos. A song's practice screen puts the chart under the waveform, with loop, speed and a metronome beside it.",
			'Practice time is tracked song by song, and kept even if the tab closes. The Log shows your week.',
			"Mark songs Learning, Needs work or Solid. Time a run and use it as the song's length.",
			'Guitar Pro and TuxGuitar files open in a tab player that plays along, with a moving cursor, mute and solo, speed and a count-in.'
		],
		fixed: [
			'Tapping songs quickly into a setlist no longer loses all but the last one.',
			'Commenting on a demo no longer stops the playback and sends it back to the start.',
			'The loop shortcuts work after clicking the waveform or a knob.',
			"Security: shared setlist pages are never cached with a signed-in visitor's session, and sign-in links can't send you off Setlist."
		]
	},
	{
		version: '1.3.0',
		date: '2026-06-12',
		title: 'Demos, gaps and Rehearse',
		new: [
			'Demos: every band gets a place for rough recordings. Upload new versions, sort them into folders, and leave comments pinned to a moment on the waveform.',
			"Gaps: put a timed break between songs, with a label. It counts toward the set's total.",
			'Rehearse: run a set top to bottom with its audio.',
			'Songs carry rehearsal audio ("Full mix", "No guitar") and charts: PDF, Word and Guitar Pro.',
			'A practice page for every song, with an A/B loop, speed that keeps the pitch, and pre-roll.',
			"Print a setlist as a stage sheet, with the band's logo.",
			'Reset a forgotten password.',
			'A Help page.'
		],
		improved: [
			'Big audio files are compressed in your browser before they upload.',
			'The sidebar can stay open, stay closed, or open when you point at it.'
		]
	},
	{
		version: '1.2.0',
		date: '2026-03-13',
		title: 'Tested end to end',
		new: ['Sign in with an email and password as well as with Google.'],
		improved: [
			"Every main journey, from signing in to building, sharing and band sets, is now tested end to end against a real database before it ships, including checks that nobody can see another band's data."
		]
	},
	{
		version: '1.1.0',
		date: '2026-02-27',
		title: 'A front page',
		new: [
			"A front page for anyone who isn't signed in.",
			"Band settings, for the band's name and logo.",
			'Band songs get the same length filters and sorting as your own library.'
		],
		improved: ['Drop a logo anywhere on its box to upload it.'],
		fixed: [
			'Security: a band with an open invite could be seen by anyone signed in. Now it takes the invite link.'
		]
	},
	{
		version: '1.0.0',
		date: '2026-02-22',
		title: 'First set',
		summary: 'Setlist starts here: your songs, timed sets, and the band.',
		new: [
			'Songs: a name and a length. Add a batch at once, then search and filter.',
			'Setlists: drag songs in and watch the running total against your target time.',
			'Share a setlist with one public link. Nobody needs an account to read it.',
			'Bands: invite your bandmates, share songs, and build sets together.',
			'Sign in with Google. Dark and light themes, and it works on a phone.'
		]
	}
];
