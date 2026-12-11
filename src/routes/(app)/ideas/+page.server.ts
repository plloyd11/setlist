import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Enough of each band's demos to choose from, most recently active first */
const DEMOS_SHOWN = 300;

/**
 * Takes live in the browser, so all the server has to say is where one can be sent:
 * the bands this musician is in, and their demos for a take to join as a riff (RLS
 * narrows both reads to those bands).
 */
export const load: PageServerLoad = async ({ locals: { supabase, safeGetSession } }) => {
	const { session } = await safeGetSession();
	if (!session) {
		throw redirect(303, '/auth');
	}

	const [{ data: bands }, { data: demos }] = await Promise.all([
		supabase.from('bands').select('id, name').order('name'),
		supabase
			.from('tracks')
			.select('id, band_id, title')
			.order('updated_at', { ascending: false })
			.limit(DEMOS_SHOWN)
	]);
	return {
		bands: (bands ?? []) as { id: string; name: string }[],
		demos: (demos ?? []) as { id: string; band_id: string; title: string }[]
	};
};
