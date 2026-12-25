/**
 * An admin adds a waiting screen as a display (D7): the display is made in
 * homeCore as the admin, exactly as Settings → Displays makes one, its pages
 * are kept as that page keeps them, and its key is held for the waiting
 * tablet alone. The key is never sent back here.
 */
import type { RequestHandler } from './$types';
import { coreUrl } from '#server/config.js';
import { resolveSession } from '#server/session.js';
import { json } from '#lib/server/http.js';
import { docs } from '#lib/server/docs.js';
import { displayDocId } from '#lib/server/display.js';
import { pairing } from '#lib/server/pairing.js';
import { adminOf, secure } from '#lib/server/pairingHttp.js';

export const POST: RequestHandler = async (event) => {
	const admin = await adminOf(event, 'adding a waiting screen');
	if (!admin.ok) return admin.response;
	const reply = (body: unknown, status = 200) => json(body, status, admin.setCookies);

	const body = (await event.request.json().catch(() => ({}))) as {
		name?: unknown;
		pages?: unknown;
	};
	const name = typeof body.name === 'string' ? body.name.trim() : '';
	if (name === '' || name.length > 80) return reply({ error: 'Give the display a name.' }, 400);
	const pages =
		Array.isArray(body.pages) && body.pages.every((p) => typeof p === 'string' && p.length < 200)
			? (body.pages as string[]).slice(0, 40)
			: undefined;
	if (body.pages !== undefined && pages === undefined)
		return reply({ error: 'Those pages could not be read.' }, 400);

	// Before anything is made: a code that ran out makes no display.
	if (!pairing().isWaiting(event.params.code)) {
		console.warn(
			`display pairing: ${admin.person.username} tried to add a code that isn't waiting (it ran out, or was answered already)`
		);
		return reply({ error: 'That screen is no longer waiting. Ask it for a new code.' }, 404);
	}

	const session = await resolveSession(event.request.headers.get('cookie'), {
		core: coreUrl(),
		secure: secure(event)
	});
	if (session === undefined) return reply({ error: 'Not signed in.' }, 401);
	let res: Response;
	try {
		res = await fetch(`${coreUrl()}/api/v1/displays`, {
			method: 'POST',
			headers: { authorization: `Bearer ${session.token}`, 'content-type': 'application/json' },
			body: JSON.stringify({ name })
		});
	} catch (e) {
		console.error(`display pairing: homeCore did not answer when making the display ${name}: ${e}`);
		return reply({ error: 'homeCore is not answering.' }, 502);
	}
	const made = (await res.json().catch(() => ({}))) as {
		id?: string;
		token?: string;
		error?: string;
	};
	if (!res.ok || typeof made.token !== 'string' || typeof made.id !== 'string') {
		console.error(
			`display pairing: homeCore would not make the display ${name} (${res.status}): ${made.error ?? 'no reason given'}`
		);
		return reply(
			{ error: made.error ?? 'homeCore would not make the display.' },
			res.ok ? 502 : res.status
		);
	}

	let pagesKept = true;
	if (pages !== undefined && pages.length > 0) {
		const written = await docs()
			.write('display', displayDocId(made.id), { pages }, 0)
			.catch(() => null);
		if (!written?.ok) {
			pagesKept = false;
			console.warn(
				`display pairing: the display ${name} was made but its pages could not be kept; it shows the usual pages until they are set in Settings, Displays`
			);
		}
	}

	if (!pairing().approve(event.params.code, made.token, name)) {
		// The code ran out between the check and now. The display exists; say so,
		// so the admin deletes it or sets the tablet up again, and nothing is left unexplained.
		console.warn(
			`display pairing: the display ${name} was made but its screen stopped waiting; it needs a new code, or deleting`
		);
		return reply(
			{
				error: `${name} was made, but the screen stopped waiting. Delete it and ask the screen for a new code.`,
				id: made.id
			},
			409
		);
	}
	console.log(`display pairing: ${admin.person.username} added the waiting screen as ${name}`);
	return reply({ id: made.id, name, pages_kept: pagesKept });
};
