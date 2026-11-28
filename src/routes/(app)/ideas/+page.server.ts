import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * Takes live in the browser, so all the server has to say is where one can be sent:
 * the bands this musician is in (RLS narrows the read to those).
 */
export const load: PageServerLoad = async ({ locals: { supabase, safeGetSession } }) => {
	const { session } = await safeGetSession();
	if (!session) {
		throw redirect(303, '/auth');
	}

	const { data: bands } = await supabase.from('bands').select('id, name').order('name');
	return { bands: (bands ?? []) as { id: string; name: string }[] };
};
