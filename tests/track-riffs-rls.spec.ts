/**
 * Who can reach a demo's riffs: anyone in the band can see them, add one and comment
 * on one; a riff is its player's to rename or remove, and the band owner's; nobody
 * outside the band gets anywhere. These talk to Supabase directly with
 * publishable-key clients, so they test the database's own rules.
 *
 * REQUIRES migration 20261210180000_create_track_riffs.sql.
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

function riffRow(trackId: string, bandId: string, by: string, name = 'Chorus idea') {
	return {
		track_id: trackId,
		name,
		storage_path: `bands/${bandId}/tracks/${crypto.randomUUID()}.mp3`,
		file_name: 'riff.mp3',
		mime_type: 'audio/mpeg',
		file_size_bytes: 1000,
		duration_seconds: 4,
		recorded_by: by
	};
}

test.describe.serial('Riffs are the band’s', () => {
	let owner: Awaited<ReturnType<typeof signedIn>>;
	let player: Awaited<ReturnType<typeof signedIn>>;
	let bandmate: Awaited<ReturnType<typeof signedIn>>;
	let stranger: Awaited<ReturnType<typeof signedIn>>;
	let bandId: string;
	let otherBandId: string;
	let trackId: string;
	let riffId: string;

	test.beforeAll(async () => {
		const base = Date.now();
		owner = await signedIn(base);
		player = await signedIn(base + 1);
		bandmate = await signedIn(base + 2);
		stranger = await signedIn(base + 3);

		const { data: bands } = await adminClient
			.from('bands')
			.insert([
				{ name: 'Riff Band', owner_id: owner.id },
				{ name: 'Stranger Band', owner_id: stranger.id }
			])
			.select();
		bandId = bands!.find((band) => band.name === 'Riff Band')!.id;
		otherBandId = bands!.find((band) => band.name === 'Stranger Band')!.id;
		await adminClient.from('band_members').insert([
			{ band_id: bandId, user_id: owner.id, role: 'owner' },
			{ band_id: bandId, user_id: player.id, role: 'member' },
			{ band_id: bandId, user_id: bandmate.id, role: 'member' },
			{ band_id: otherBandId, user_id: stranger.id, role: 'owner' }
		]);

		const { data: track } = await adminClient
			.from('tracks')
			.insert({ band_id: bandId, title: 'Riff demo', created_by: owner.id })
			.select()
			.single();
		trackId = track!.id;
	});

	test.afterAll(async () => {
		await adminClient.from('bands').delete().in('id', [bandId, otherBandId]);
		for (const each of [owner, player, bandmate, stranger]) {
			await each.client.auth.signOut({ scope: 'local' });
			await deleteTestUser(each.id);
		}
	});

	test('a member adds a riff, and the rest of the band is told', async () => {
		const { data, error } = await player.client
			.from('track_riffs')
			.insert(riffRow(trackId, bandId, player.id))
			.select('id')
			.single();
		expect(error).toBeNull();
		riffId = data!.id;

		const { data: told } = await adminClient
			.from('notifications')
			.select('user_id, kind, track_id, riff_id, actor_id')
			.eq('riff_id', riffId);
		expect(told?.map((row) => row.user_id).sort()).toEqual([owner.id, bandmate.id].sort());
		expect(told?.every((row) => row.kind === 'riff_added' && row.actor_id === player.id)).toBe(
			true
		);
	});

	test('nobody adds a riff as someone else, to another band, or with audio elsewhere', async () => {
		const asSomeoneElse = await bandmate.client
			.from('track_riffs')
			.insert(riffRow(trackId, bandId, player.id));
		expect(asSomeoneElse.error).not.toBeNull();

		const fromOutside = await stranger.client
			.from('track_riffs')
			.insert(riffRow(trackId, bandId, stranger.id));
		expect(fromOutside.error).not.toBeNull();

		// The file has to be in the demo's band's folder
		const elsewhere = await player.client.from('track_riffs').insert({
			...riffRow(trackId, bandId, player.id),
			storage_path: `bands/${otherBandId}/tracks/x.mp3`
		});
		expect(elsewhere.error).not.toBeNull();
	});

	test('the band sees it and comments on it; nobody else does', async () => {
		const { data: seen } = await bandmate.client.from('track_riffs').select('id').eq('id', riffId);
		expect(seen).toHaveLength(1);
		const { data: hidden } = await stranger.client
			.from('track_riffs')
			.select('id')
			.eq('id', riffId);
		expect(hidden).toHaveLength(0);

		const comment = await bandmate.client
			.from('track_comments')
			.insert({ riff_id: riffId, author_id: bandmate.id, body: 'Slower?' })
			.select('id')
			.single();
		expect(comment.error).toBeNull();
		const strangerComment = await stranger.client
			.from('track_comments')
			.insert({ riff_id: riffId, author_id: stranger.id, body: 'Hi' });
		expect(strangerComment.error).not.toBeNull();
		const { data: strangerReads } = await stranger.client
			.from('track_comments')
			.select('id')
			.eq('riff_id', riffId);
		expect(strangerReads).toHaveLength(0);

		// A comment is on a version or a riff, never both or neither
		const { data: version } = await adminClient
			.from('track_versions')
			.insert({
				track_id: trackId,
				version_number: 1,
				storage_path: `bands/${bandId}/tracks/${crypto.randomUUID()}.mp3`,
				file_name: 'v1.mp3',
				mime_type: 'audio/mpeg',
				file_size_bytes: 1000,
				uploaded_by: owner.id
			})
			.select('id')
			.single();
		const both = await bandmate.client.from('track_comments').insert({
			riff_id: riffId,
			version_id: version!.id,
			author_id: bandmate.id,
			body: 'Both'
		});
		expect(both.error).not.toBeNull();

		// The comment tells the riff's player, as one on a version would
		await expect
			.poll(async () => {
				const { data } = await adminClient
					.from('notifications')
					.select('kind')
					.eq('user_id', player.id)
					.eq('comment_id', comment.data!.id);
				return data?.map((row) => row.kind);
			})
			.toEqual(['comment']);
	});

	test("a riff is its player's to rename or remove, and the owner's", async () => {
		const { data: notMine } = await bandmate.client
			.from('track_riffs')
			.update({ name: 'Mine now' })
			.eq('id', riffId)
			.select('id');
		expect(notMine).toHaveLength(0);
		const { data: notMineGone } = await bandmate.client
			.from('track_riffs')
			.delete()
			.eq('id', riffId)
			.select('id');
		expect(notMineGone).toHaveLength(0);

		const { data: renamed } = await player.client
			.from('track_riffs')
			.update({ name: 'Chorus, slower' })
			.eq('id', riffId)
			.select('name');
		expect(renamed).toEqual([{ name: 'Chorus, slower' }]);

		// Only the name: the file it points at stays put
		const moved = await player.client
			.from('track_riffs')
			.update({ storage_path: `bands/${bandId}/tracks/other.mp3` })
			.eq('id', riffId);
		expect(moved.error).not.toBeNull();

		const { data: removed } = await owner.client
			.from('track_riffs')
			.delete()
			.eq('id', riffId)
			.select('id');
		expect(removed).toHaveLength(1);

		// Its notifications and comments went with it
		const { data: left } = await adminClient
			.from('notifications')
			.select('id')
			.eq('riff_id', riffId);
		expect(left).toHaveLength(0);
	});
});
