import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Members moved into Settings, beside the band's name and logo. Keep old bookmarks working.
export const GET: RequestHandler = ({ params }) => {
	throw redirect(301, `/bands/${params.id}/settings#members`);
};
