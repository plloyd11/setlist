/**
 * Who can reach a tab's sync map: anyone who can see the song (its owner and members
 * of a band it's in), and nobody else. These talk to Supabase directly with
 * publishable-key clients, so they test the database's own rules.
 */
import { test, expect } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createTestUser, deleteTestUser } from './helpers/auth';
import { adminClient } from './helpers/supabase-admin';

const url = process.env.PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

async function signedIn(tag: number) {
	const user = await createTestUser(tag);
	const client: SupabaseClient = createClient(url, publishableKey, {
		auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
	});
	const { error } = await client.auth.signInWithPassword({
		email: user.email,
		password: user.password
	});
	if (error) throw new Error(`Sign-in failed: ${error.message}`);
	return { id: user.id, client };
}

const point = (ms: number) => [
	{ barIndex: 0, barPosition: 0, barOccurence: 0, millisecondOffset: ms }
];

test.describe.serial('Tab sync maps are the band’s', () => {
	let owner: Awaited<ReturnType<typeof signedIn>>;
	let bandmate: Awaited<ReturnType<typeof signedIn>>;
	let stranger: Awaited<ReturnType<typeof signedIn>>;
	let bandId: string;
	let songId: string;
	let otherSongId: string;
	let fileId: string;
	let audioId: string;
	let otherAudioId: string;

	test.beforeAll(async () => {
		const base = Date.now();
		owner = await signedIn(base);
		bandmate = await signedIn(base + 1);
		stranger = await signedIn(base + 2);

		const { data: band } = await adminClient
			.from('bands')
			.insert({ name: 'Sync Band', owner_id: owner.id })
			.select()
			.single();
		bandId = band!.id;
		await adminClient.from('band_members').insert([
			{ band_id: bandId, user_id: owner.id, role: 'owner' },
			{ band_id: bandId, user_id: bandmate.id, role: 'member' }
		]);

		const { data: songs } = await adminClient
			.from('songs')
			.insert([
				{ user_id: owner.id, title: 'Synced Tune', duration_seconds: 100 },
				{ user_id: owner.id, title: 'Other Tune', duration_seconds: 100 }
			])
			.select();
		songId = songs!.find((s) => s.title === 'Synced Tune')!.id;
		otherSongId = songs!.find((s) => s.title === 'Other Tune')!.id;
		await adminClient
			.from('band_songs')
			.insert({ band_id: bandId, song_id: songId, added_by: owner.id });

		// Rows only: the map never touches the files themselves
		const { data: file } = await adminClient
			.from('song_files')
			.insert({
				song_id: songId,
				storage_path: `songs/${songId}/${crypto.randomUUID()}.gp`,
				file_name: 'riff.gp',
				mime_type: 'application/octet-stream',
				file_size_bytes: 10
			})
			.select()
			.single();
		fileId = file!.id;
		const audio = (forSong: string) => ({
			song_id: forSong,
			storage_path: `songs/${forSong}/${crypto.randomUUID()}.wav`,
			file_name: 'mix.wav',
			mime_type: 'audio/wav',
			file_size_bytes: 10,
			duration_seconds: 100
		});
		const { data: mixes } = await adminClient
			.from('song_audio')
			.insert([audio(songId), audio(otherSongId)])
			.select();
		audioId = mixes!.find((m) => m.song_id === songId)!.id;
		otherAudioId = mixes!.find((m) => m.song_id === otherSongId)!.id;
	});

	test.afterAll(async () => {
		await adminClient.from('bands').delete().eq('id', bandId);
		await adminClient.from('songs').delete().in('id', [songId, otherSongId]);
		for (const user of [owner, bandmate, stranger]) await deleteTestUser(user.id);
	});

	test('the owner lines a chart up with a mix', async () => {
		const { error } = await owner.client.from('tab_sync_maps').insert({
			song_file_id: fileId,
			song_audio_id: audioId,
			song_id: songId,
			points: point(4000)
		});
		expect(error).toBeNull();
	});

	test('a bandmate sees it and can fix it; the last save wins', async () => {
		const { data } = await bandmate.client.from('tab_sync_maps').select('points');
		expect(data).toHaveLength(1);

		const { data: updated, error } = await bandmate.client
			.from('tab_sync_maps')
			.update({ points: point(4200), updated_by: bandmate.id })
			.eq('song_file_id', fileId)
			.select('points, updated_by');
		expect(error).toBeNull();
		expect(updated?.[0].points[0].millisecondOffset).toBe(4200);
		expect(updated?.[0].updated_by).toBe(bandmate.id);
	});

	test('nobody can sign a save as someone else', async () => {
		const { error } = await bandmate.client
			.from('tab_sync_maps')
			.update({ updated_by: owner.id })
			.eq('song_file_id', fileId);
		expect(error).not.toBeNull();
	});

	test('a stranger can neither see nor write one', async () => {
		const { data } = await stranger.client.from('tab_sync_maps').select('*');
		expect(data).toEqual([]);

		const { error } = await stranger.client.from('tab_sync_maps').insert({
			song_file_id: fileId,
			song_audio_id: audioId,
			song_id: songId,
			points: point(1)
		});
		expect(error).not.toBeNull();

		const { data: changed } = await stranger.client
			.from('tab_sync_maps')
			.update({ points: point(1), updated_by: stranger.id })
			.eq('song_file_id', fileId)
			.select();
		expect(changed ?? []).toEqual([]);
		const { data: removed } = await stranger.client
			.from('tab_sync_maps')
			.delete()
			.eq('song_file_id', fileId)
			.select();
		expect(removed ?? []).toEqual([]);
	});

	test('a chart and a mix of different songs, or an empty map, are refused', async () => {
		const { error: mixedUp } = await owner.client.from('tab_sync_maps').insert({
			song_file_id: fileId,
			song_audio_id: otherAudioId,
			song_id: songId,
			points: point(0)
		});
		expect(mixedUp).not.toBeNull();

		const { error: empty } = await owner.client
			.from('tab_sync_maps')
			.update({ points: [], updated_by: owner.id })
			.eq('song_file_id', fileId);
		expect(empty).not.toBeNull();
	});

	test('deleting the chart or the mix takes the map with it', async () => {
		await adminClient.from('song_audio').delete().eq('id', audioId);
		const { data } = await adminClient
			.from('tab_sync_maps')
			.select('song_file_id')
			.eq('song_file_id', fileId);
		expect(data).toEqual([]);
	});
});
