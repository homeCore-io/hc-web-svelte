/**
 * The screens waiting to be added as displays, for an admin in
 * Settings → Displays: each one's code, browser and address, never its secret.
 */
import type { RequestHandler } from './$types';
import { json } from '#lib/server/http.js';
import { pairing } from '#lib/server/pairing.js';
import { adminOf } from '#lib/server/pairingHttp.js';

export const GET: RequestHandler = async (event) => {
	const admin = await adminOf(event, 'listing waiting screens');
	if (!admin.ok) return admin.response;
	return json({ waiting: pairing().waiting() }, 200, admin.setCookies);
};
