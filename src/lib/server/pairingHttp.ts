/**
 * What the pairing routes share (`/ui/display/pair…`): the tablet's cookie,
 * and who may see and answer the screens that are waiting.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { json, secure } from './http.js';
import { whoIs, type Person } from './identity.js';

/** The tablet's secret for its own pairing, kept where page scripts can't read it. */
export const PAIR = 'hc_pair';

export function pairCookie(secret: string, seconds: number, isSecure: boolean): string {
	return [
		`${PAIR}=${encodeURIComponent(secret)}`,
		'Path=/ui/display',
		`Max-Age=${Math.max(0, Math.floor(seconds))}`,
		'HttpOnly',
		'SameSite=Strict',
		...(isSecure ? ['Secure'] : [])
	].join('; ');
}

/** Where a request came from, as far as this server can tell. */
export function addressOf(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

/**
 * The admin asking, or the refusal to send. homeCore's own answer decides
 * (S4): an admin is whoever may manage people, as the app judges it too.
 */
export async function adminOf(
	event: RequestEvent,
	what: string
): Promise<{ ok: true; person: Person; setCookies: string[] } | { ok: false; response: Response }> {
	const who = await whoIs(event);
	if (!who.ok)
		return { ok: false, response: json({ error: who.error }, who.status, who.setCookies) };
	if (who.person.display || !who.person.scopes.includes('users:write')) {
		console.warn(
			`display pairing: ${who.person.username || 'a display'} was refused (${what}): only an admin may add displays`
		);
		return {
			ok: false,
			response: json({ error: 'Only an admin can add displays.' }, 403, who.setCookies)
		};
	}
	return { ok: true, person: who.person, setCookies: who.setCookies };
}

export { secure };
