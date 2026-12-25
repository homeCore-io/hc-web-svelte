/**
 * A screen asks to become a display (D7), with no key typed on it: it is
 * given a short code to show, and asks here until an admin answers in
 * Settings → Displays. The display's key arrives as the display cookie and
 * is never in the page.
 */
import type { RequestHandler } from './$types';
import { displayCookies, parseCookies } from '#server/session.js';
import { json } from '#lib/server/http.js';
import { pairing } from '#lib/server/pairing.js';
import { PAIR, addressOf, pairCookie, secure } from '#lib/server/pairingHttp.js';

/** Start: a new code for this screen. Anyone may ask; nothing is granted by asking. */
export const POST: RequestHandler = async (event) => {
	const address = addressOf(event);
	const started = pairing().start(event.request.headers.get('user-agent') ?? '', address);
	if (!started.ok) {
		console.warn(`display pairing: no code given to ${address}: ${started.error}`);
		return json({ error: started.error }, started.status);
	}
	const seconds = (Date.parse(started.expires_at) - Date.now()) / 1000;
	console.log(`display pairing: ${address} is waiting with code ${started.code}`);
	return json({ state: 'waiting', code: started.code, expires_at: started.expires_at }, 200, [
		pairCookie(started.secret, seconds, secure(event))
	]);
};

/** How this screen stands. Approved: it becomes the display, here and now. */
export const GET: RequestHandler = async (event) => {
	const secret = parseCookies(event.request.headers.get('cookie'))[PAIR];
	if (!secret) return json({ state: 'none' });
	const polled = pairing().poll(secret);
	if (polled.state === 'waiting') return json(polled);
	const forget = pairCookie('', 0, secure(event));
	if (polled.state === 'approved') {
		console.log(`display pairing: ${addressOf(event)} is now the display ${polled.name}`);
		return json({ state: 'approved', name: polled.name }, 200, [
			...displayCookies(polled.key, secure(event)),
			forget
		]);
	}
	return json({ state: polled.state }, 200, [forget]);
};
