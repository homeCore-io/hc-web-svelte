/**
 * Pairing a screen as a display, the browser's side: wording and the small
 * sums shared by the tablet's page and Settings → Displays.
 */

/** A screen waiting to be added, as `/ui/display/pairs` lists it. */
export interface WaitingScreen {
	code: string;
	agent: string;
	address: string;
	asked_at: string;
	expires_at: string;
}

/** What the tablet is told when it asks how it stands. */
export interface PairState {
	state: 'none' | 'waiting' | 'approved' | 'refused' | 'expired';
	code?: string;
	expires_at?: string;
	name?: string;
	error?: string;
}

/** `K7M4QX` as it is read out: `K7M 4QX`. */
export function spoken(code: string): string {
	const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
	return c.length > 3 ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

/** The code in a link (`?pair=k7m-4qx`), tidied; nothing if it isn't one. */
export function codeFrom(param: string | null | undefined): string | undefined {
	const c = (param ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
	return c.length === 6 ? c : undefined;
}

/** `9:42` left of a code's life; `0:00` once it has run out. */
export function leftOf(expiresAt: string | undefined, now: number): string {
	const ms = expiresAt ? Date.parse(expiresAt) - now : 0;
	const s = Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 1000)) : 0;
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Whether a code's time is up. */
export function ranOut(expiresAt: string | undefined, now: number): boolean {
	return !expiresAt || !(Date.parse(expiresAt) > now);
}

/** A waiting screen's age: `just now`, `40 s ago`, `3 min ago`. */
export function askedAgo(askedAt: string, now: number): string {
	const s = Math.max(0, Math.round((now - Date.parse(askedAt)) / 1000));
	if (!Number.isFinite(s) || s < 10) return 'just now';
	return s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
}

/** The waiting screens with the one a link named first. */
export function inOrder(waiting: WaitingScreen[], first: string | undefined): WaitingScreen[] {
	if (!first) return waiting;
	return [...waiting].sort((a, b) => Number(b.code === first) - Number(a.code === first));
}

/** The address a tablet opens to be set up, said without the scheme when plain. */
export function setupAddress(origin: string): string {
	return `${origin}/display`;
}

/**
 * Make a display and turn this browser into it, in one go: for an admin
 * standing at the screen. The same calls as Settings → Displays and the
 * tablet's key form make, one after another; the key is never shown.
 */
export async function becomeDisplay(
	name: string,
	pages: string[],
	send: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; error: string; made?: string }> {
	const post = (url: string, body: unknown, method = 'POST') =>
		send(url, {
			method,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		}).catch(() => null);
	const res = await post('/api/v1/displays', { name });
	const made = (await res?.json().catch(() => ({}))) as {
		id?: string;
		token?: string;
		error?: string;
	};
	if (!res?.ok || !made.token || !made.id)
		return { ok: false, error: made.error ?? 'homeCore would not make the display.' };
	// Its pages, while this browser is still the admin; after enrolling it may not write them.
	if (pages.length > 0) {
		const kept = await post(`/ui/displays/${made.id}`, { pages, version: 0 }, 'PUT');
		if (!kept?.ok)
			return {
				ok: false,
				made: made.id,
				error: `${name} was made, but its pages could not be kept. Delete it below and try again.`
			};
	}
	const enrolled = await post('/ui/display/enroll', { key: made.token });
	if (!enrolled?.ok) {
		const said = (await enrolled?.json().catch(() => ({}))) as { error?: string };
		return {
			ok: false,
			made: made.id,
			error: `${name} was made, but this screen could not become it${said.error ? `: ${said.error}` : '.'} Delete it below and try again.`
		};
	}
	return { ok: true };
}
