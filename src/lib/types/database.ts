export interface Song {
	id: string;
	user_id: string;
	title: string;
	duration_seconds: number;
	notes: string | null;
	created_at: string;
}

export interface Profile {
	id: string;
	display_name: string | null;
	logo_url: string | null;
	created_at: string;
	updated_at: string;
}

/**
 * Styling for the printable sheet, stored as JSONB on setlists.
 * Keys are snake_case because the value round-trips through the
 * get_shared_setlist RPC untransformed. Null column = app defaults
 * (see DEFAULT_PRINT_SETTINGS in #lib/utils/printSettings.js).
 */
export interface PrintSettings {
	font_family: 'display' | 'sans' | 'serif' | 'mono';
	font_size: number;
	line_spacing: number;
	text_align: 'left' | 'center';
	show_title: boolean;
	show_venue_date: boolean;
	show_notes: boolean;
	show_numbers: boolean;
	show_logo: boolean;
	show_dividers: boolean;
	logo_size: 'sm' | 'md' | 'lg';
}

export interface Setlist {
	id: string;
	user_id: string;
	name: string;
	gig_date: string | null;
	venue: string | null;
	target_seconds: number | null;
	transition_seconds: number;
	share_token: string | null;
	band_id: string | null;
	print_settings: PrintSettings | null;
	created_at: string;
	updated_at: string;
}

export interface SetlistSong {
	id: string;
	setlist_id: string;
	song_id: string | null;
	gap_seconds: number | null;
	gap_label: string | null;
	position: number;
	created_at: string;
}

export interface Band {
	id: string;
	name: string;
	owner_id: string;
	logo_url: string | null;
	// Dark variant for light backgrounds (print sheet, share page); null = use logo_url
	logo_dark_url: string | null;
	created_at: string;
	updated_at: string;
}

export interface BandMember {
	id: string;
	band_id: string;
	user_id: string;
	role: 'owner' | 'member';
	joined_at: string;
}

export interface BandSong {
	id: string;
	band_id: string;
	song_id: string;
	added_by: string | null;
	added_at: string;
}

export interface BandInvite {
	id: string;
	band_id: string;
	token: string;
	created_by: string | null;
	used_by: string | null;
	used_at: string | null;
	created_at: string;
	expires_at: string;
}

/**
 * A rehearsal audio variant attached to a library song — e.g. "Full mix",
 * "No guitar". Visibility mirrors the song's (owner + band members when the
 * song is band-linked); only the owner uploads/manages.
 */
export interface SongAudio {
	id: string;
	song_id: string;
	label: string | null;
	storage_path: string;
	file_name: string;
	mime_type: string;
	file_size_bytes: number;
	duration_seconds: number | null;
	waveform_peaks: number[] | null;
	created_at: string;
}

/**
 * A chart/tab document attached to a library song — PDF, Word, Guitar Pro or TuxGuitar.
 * Visibility mirrors the song's (owner + band members when the song is
 * band-linked). The owner or anyone in a band the song is in can add one; the
 * owner can rename or delete any of them, a member only the ones they added.
 */
export interface SongFile {
	id: string;
	song_id: string;
	label: string | null;
	storage_path: string;
	file_name: string;
	mime_type: string;
	file_size_bytes: number;
	/** Who added it; null for rows written outside the app */
	uploaded_by: string | null;
	created_at: string;
}

/** Where a bar lands in a recording: alphaTab's FlatSyncPoint */
export interface TabSyncPoint {
	barIndex: number;
	/** 0 to 1 through the bar */
	barPosition: number;
	/** Which pass through the bar, for repeats: 0 the first time */
	barOccurence: number;
	millisecondOffset: number;
}

/** A chart lined up with one mix of the song, shared by everyone who can see it */
export interface TabSyncMap {
	song_file_id: string;
	song_audio_id: string;
	song_id: string;
	points: TabSyncPoint[];
	updated_by: string | null;
	updated_at: string;
}

export interface Track {
	id: string;
	band_id: string;
	folder_id: string | null;
	title: string;
	description: string | null;
	created_by: string | null;
	created_at: string;
	updated_at: string;
}

export interface TrackFolder {
	id: string;
	band_id: string;
	parent_id: string | null;
	name: string;
	created_by: string | null;
	created_at: string;
	updated_at: string;
}

export interface TrackVersion {
	id: string;
	track_id: string;
	version_number: number;
	storage_path: string;
	file_name: string;
	mime_type: string;
	file_size_bytes: number;
	duration_seconds: number | null;
	waveform_peaks: number[] | null;
	uploaded_by: string | null;
	created_at: string;
}

/**
 * A riff on a demo: a short idea any member adds beside the versions, which the
 * demo page deals out as a deck of cards. Its audio is in the `tracks` bucket.
 */
export interface TrackRiff {
	id: string;
	track_id: string;
	name: string;
	storage_path: string;
	file_name: string;
	mime_type: string;
	file_size_bytes: number;
	duration_seconds: number | null;
	waveform_peaks: number[] | null;
	recorded_by: string | null;
	created_at: string;
}

/** On a version or on a riff: exactly one of the two is set */
export interface TrackComment {
	id: string;
	version_id: string | null;
	riff_id: string | null;
	parent_id: string | null;
	author_id: string | null;
	body: string;
	timestamp_seconds: number | null;
	/** Left from when comments could be resolved. Nothing reads or writes them now. */
	resolved_at: string | null;
	resolved_by: string | null;
	created_at: string;
	/** Bandmates tagged in the body. Set when the comment is posted, never after. */
	mentions: string[];
}

/** One person's one emoji on one comment */
export interface TrackCommentReaction {
	comment_id: string;
	user_id: string;
	emoji: string;
	created_at: string;
}

export type CommentNotificationKind = 'comment' | 'reply' | 'mention';
export type EventNotificationKind = 'event_added' | 'event_moved' | 'event_cancelled';
export type NotificationKind = CommentNotificationKind | EventNotificationKind | 'riff_added';

/** What a calendar notification says about its event, as it stood when it was written */
export interface EventNotificationDetail {
	kind: BandEventKind;
	title: string | null;
	starts_on: string;
	/** "HH:MM", or null for an event with no time */
	start_time: string | null;
	location: string | null;
	/** On a move: where it was when this person last heard */
	was_starts_on?: string;
	was_start_time?: string | null;
}

/**
 * One per recipient, written by triggers only: `track_comments_notify` for a comment
 * (track and comment set), `band_events_notify` for the calendar (detail set; the
 * event is null once it's called off), `track_riffs_notify` for a riff added to a
 * demo (track and riff set, and the riff's name in `detail`).
 */
export interface Notification {
	id: string;
	user_id: string;
	actor_id: string | null;
	band_id: string;
	track_id: string | null;
	comment_id: string | null;
	event_id: string | null;
	riff_id: string | null;
	detail: EventNotificationDetail | { name: string } | null;
	kind: NotificationKind;
	read_at: string | null;
	created_at: string;
}

// ---- Band calendar ----

export type BandEventKind = 'gig' | 'practice' | 'other';

/**
 * A gig, practice or anything else on a band's calendar. The date and times are wall
 * clock where the band is (times as "HH:MM:SS" from Postgres), like a setlist's gig_date.
 */
export interface BandEvent {
	id: string;
	band_id: string;
	kind: BandEventKind;
	title: string | null;
	starts_on: string;
	start_time: string | null;
	/** Earlier than the start means it runs past midnight */
	end_time: string | null;
	location: string | null;
	notes: string | null;
	/** A gig's band setlist. Attaching one writes the gig's date and venue onto it. */
	setlist_id: string | null;
	created_by: string | null;
	created_at: string;
	updated_at: string;
}

/** A day a member can't make. No row means they're free. */
export interface BandUnavailableDay {
	id: string;
	band_id: string;
	user_id: string;
	day: string;
	note: string | null;
	created_at: string;
}

/** A member's private subscribe link for one band's calendar */
export interface BandCalendarFeed {
	token: string;
	band_id: string;
	user_id: string;
	created_at: string;
}

// ---- Practice mode: private to the musician, even for band songs ----

export type SongPracticeStatus = 'learning' | 'needs_work' | 'solid';

export interface SongPractice {
	user_id: string;
	song_id: string;
	status: SongPracticeStatus;
	note: string | null;
	updated_at: string;
}

export interface PracticeSession {
	id: string;
	user_id: string;
	started_at: string;
	last_active_at: string;
	ended_at: string | null;
}

export interface PracticeSessionItem {
	id: string;
	session_id: string;
	/** Songwriting may carry the song being written in `song_id` */
	kind: 'song' | 'exercise' | 'skill' | 'songwriting';
	song_id: string | null;
	exercise_id: string | null;
	skill_id: string | null;
	label: string;
	practice_seconds: number;
	run_seconds: number | null;
	run_source: 'audio' | 'stopwatch' | null;
	length_before_apply: number | null;
	note: string | null;
	created_at: string;
}

export interface Skill {
	id: string;
	user_id: string;
	title: string;
	notes: string | null;
	goal_bpm: number | null;
	source: 'own' | 'curated' | 'claude';
	curated_key: string | null;
	lesson: Record<string, unknown> | null;
	created_at: string;
	updated_at: string;
}

export interface SkillTempoLog {
	id: string;
	skill_id: string;
	bpm: number;
	note: string | null;
	logged_at: string;
}

export interface Exercise {
	id: string;
	user_id: string;
	skill_id: string | null;
	title: string;
	notes: string | null;
	target_seconds: number;
	routine_position: number | null;
	created_at: string;
	updated_at: string;
}

export type ExerciseAudio = Omit<SongAudio, 'song_id'> & { exercise_id: string };
export type ExerciseFile = Omit<SongFile, 'song_id' | 'uploaded_by'> & { exercise_id: string };

/** A cab IR a musician uploaded, kept with their account (the rig plays its browser copy) */
export interface RigIr {
	id: string;
	user_id: string;
	name: string;
	storage_path: string;
	file_size_bytes: number;
	created_at: string;
}
