/** An admin says a waiting screen isn't theirs: it is told so, and its code ends. */
import type { RequestHandler } from './$types';
import { json } from '#lib/server/http.js';
import { pairing } from '#lib/server/pairing.js';
import { adminOf } from '#lib/server/pairingHttp.js';

export const POST: RequestHandler = async (event) => {
	const admin = await adminOf(event, 'refusing a waiting screen');
	if (!admin.ok) return admin.response;
	if (!pairing().refuse(event.params.code)) {
		console.warn(
			`display pairing: ${admin.person.username} refused a code that isn't waiting (it ran out, or was answered already)`
		);
		return json({ error: 'That screen is no longer waiting.' }, 404, admin.setCookies);
	}
	console.log(
		`display pairing: ${admin.person.username} refused the screen waiting with that code`
	);
	return json({ refused: true }, 200, admin.setCookies);
};
