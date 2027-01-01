/**
 * After homeCore uses one device in place of another (`POST
 * /devices/{id}/replace-with`), the UI server's own documents follow:
 * everything that pointed at the first device (a favorite, a card on a page,
 * a room's audio or temperature source, an "ask first" choice, a console
 * tab) points at the one used instead (`remapDevice`).
 *
 * Takes homeCore's `devices:write`, and only acts once homeCore says the
 * replacement happened: nothing it holds names the first device any more
 * (`GET /devices/{id}/uses` counts 0) and the second is there. A request
 * can't scramble anyone's pages by naming devices that weren't replaced.
 * Safe to send again: a document already changed is left as it is.
 */
import type { RequestHandler } from './$types';
import { json, secure } from '#lib/server/http.js';
import { whoIs } from '#lib/server/identity.js';
import { docs } from '#lib/server/docs.js';
import { coreUrl } from '#server/config.js';
import { resolveSession } from '#server/session.js';
import { remapDevice } from '#lib/remap.js';

const KINDS = ['house', 'display', 'person'];
/** `<instance>.<local id>`, as homeCore makes device ids. */
const DEVICE_ID = /^[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_-]{0,63}$/;

export const POST: RequestHandler = async (event) => {
	const who = await whoIs(event);
	if (!who.ok) return json({ error: who.error }, who.status, who.setCookies);
	if (!who.person.scopes.includes('devices:write'))
		return json({ error: 'Only people who may change devices can do this.' }, 403, who.setCookies);

	const body = (await event.request.json().catch(() => ({}))) as { from?: unknown; to?: unknown };
	const from = typeof body.from === 'string' ? body.from : '';
	const to = typeof body.to === 'string' ? body.to : '';
	if (!DEVICE_ID.test(from) || !DEVICE_ID.test(to) || from === to)
		return json({ error: 'Name two different devices.' }, 400, who.setCookies);

	// homeCore's word that the replacement happened.
	const session = await resolveSession(event.request.headers.get('cookie'), {
		core: coreUrl(),
		secure: secure(event)
	});
	const ask = (path: string) =>
		fetch(`${coreUrl()}/api/v1${path}`, {
			headers: { authorization: `Bearer ${session?.token ?? ''}` }
		});
	let left: number;
	let there: boolean;
	try {
		const [uses, device] = await Promise.all([
			// Only what homeCore itself holds: no plugin is asked, so none is waited for.
			ask(`/devices/${encodeURIComponent(from)}/uses?plugins=false`),
			ask(`/devices/${encodeURIComponent(to)}`)
		]);
		if (!uses.ok) throw new Error(String(uses.status));
		if (!device.ok && device.status !== 404) throw new Error(String(device.status));
		const said = (await uses.json()) as { count?: unknown };
		left = typeof said.count === 'number' ? said.count : Number.NaN;
		there = device.ok;
	} catch (e) {
		console.warn(
			`Devices: could not ask homeCore whether ${from} was replaced by ${to} (${String(e)}); the app's own pages were left as they are. Send the request again.`
		);
		return json({ error: 'homeCore is not answering.' }, 502, who.setCookies);
	}
	if (!there || left !== 0)
		return json(
			{ error: 'homeCore hasn’t finished using that device instead.' },
			409,
			who.setCookies
		);

	let changed = 0;
	const missed: string[] = [];
	for (const kind of KINDS) {
		for (const id of await docs().ids(kind)) {
			// Another write may land between read and write; try again on that.
			let done = false;
			for (let attempt = 0; attempt < 3 && !done; attempt++) {
				const doc = await docs().read(kind, id);
				if (!doc) break;
				const { version, updated_at: _at, ...rest } = doc;
				const next = remapDevice(rest, from, to) as Record<string, unknown>;
				if (JSON.stringify(next) === JSON.stringify(rest)) {
					done = true;
					break;
				}
				const written = await docs().write(kind, id, next, version);
				if (written.ok) {
					changed++;
					done = true;
				}
			}
			if (!done && (await docs().read(kind, id))) missed.push(`${kind}/${id}`);
		}
	}
	if (missed.length > 0) {
		console.warn(
			`Devices: ${missed.join(', ')} kept naming ${from} after it was replaced by ${to}: each was being saved by someone else three times over. Send the request again.`
		);
		return json(
			{ error: 'Some pages were being changed and were not updated. Try again.', changed },
			503,
			who.setCookies
		);
	}
	return json({ changed }, 200, who.setCookies);
};
