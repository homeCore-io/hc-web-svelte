/**
 * An admin's changes to devices (A1): several at once, and deleting. homeCore
 * announces each (device_metadata_changed, device_removed), so every open
 * screen follows from its event stream.
 *
 * Each answers null when done, or what went wrong, in words for a person.
 */
import { DAY_MODE, NIGHT_MODE, isModeId } from './coreIds.js';
import { mayStillBeOn } from './deviceReplace.js';
import type { Cleaned, MayStillBeOn, PluginReferences, TurnedOff } from './deviceReplace.js';

async function call(method: string, path: string, body?: unknown): Promise<string | null> {
	let res: Response;
	try {
		res = await fetch(`/api/v1${path}`, {
			method,
			headers: body === undefined ? undefined : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch {
		return 'homeCore is not answering.';
	}
	if (res.ok) return null;
	if (res.status === 401 || res.status === 403) return "You aren't allowed to change this.";
	const said = (await res.json().catch(() => ({}))) as { error?: unknown };
	return typeof said.error === 'string' ? said.error : `homeCore said no (${res.status}).`;
}

const one = (id: string) => `/devices/${encodeURIComponent(id)}`;

/** Put devices in a room by its name (made if new), or in none. One call. */
export const moveDevices = (ids: string[], roomName: string | null) =>
	call('PATCH', '/devices', { ids, area: roomName });

export interface Deleted {
	error: string | null;
	/** Rules homeCore turned off because they named a deleted device. */
	rules: string[];
	/**
	 * What else homeCore tidied (scenes, alert rules, ignores, helpers), by
	 * device id: only devices something named. From homeCore 0.3.28.
	 */
	cleaned?: Record<string, Cleaned>;
	/**
	 * The plugins whose own settings still name one of them, and those that
	 * could not be asked. From homeCore 0.3.29.
	 */
	plugins?: PluginReferences[];
	/** Not deleted: switches a plugin controls that may still be on. Ask, then send again with `mayStayOn`. */
	stillOn?: MayStillBeOn[];
	/** Whether each switch a plugin controls was turned off first, by device id. */
	turnedOff?: Record<string, TurnedOff>;
}

/**
 * Deletes devices. homeCore turns off every rule that named one (its
 * reference becomes `DELETED:<id>`) and says which.
 */
export async function deleteDevices(ids: string[], mayStayOn = false): Promise<Deleted> {
	// A mode is homeCore config (modes.toml): deleting only its device would
	// leave it to come back. Night and Day can't go at all.
	const modes = ids.filter(isModeId);
	if (modes.includes(NIGHT_MODE) || modes.includes(DAY_MODE))
		return { error: 'Night Mode and Day Mode are built in and can’t be deleted.', rules: [] };
	// The plugins whose settings still follow a deleted mode (homeCore 0.3.29 says).
	const modePlugins: PluginReferences[] = [];
	for (const id of modes) {
		const gone = await deleteMode(id);
		if (gone.error) return { error: gone.error, rules: [] };
		modePlugins.push(...gone.plugins);
	}
	ids = ids.filter((id) => !isModeId(id));
	if (ids.length === 0) return { error: null, rules: [], plugins: modePlugins };
	try {
		const res = await fetch('/api/v1/devices', {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(mayStayOn ? { ids, may_stay_on: true } : { ids })
		});
		const body = (await res.json().catch(() => ({}))) as {
			affected_rules?: string[];
			cleaned?: Record<string, Cleaned>;
			plugins?: PluginReferences[];
			may_still_be_on?: unknown[];
			turned_off?: Record<string, TurnedOff>;
			error?: string;
		};
		if (!res.ok)
			return {
				error:
					res.status === 401 || res.status === 403
						? "You aren't allowed to change this."
						: (body.error ?? `homeCore said no (${res.status}).`),
				rules: []
			};
		return {
			error: null,
			rules: body.affected_rules ?? [],
			cleaned: body.cleaned,
			plugins: [...modePlugins, ...(body.plugins ?? [])],
			stillOn: (body.may_still_be_on ?? []).flatMap((x) => mayStillBeOn(x) ?? []),
			turnedOff: body.turned_off
		};
	} catch {
		return { error: 'homeCore is not answering.', rules: [] };
	}
}

/** Deletes a mode. homeCore answers with the plugins whose settings still follow it, when any do. */
export async function deleteMode(
	id: string
): Promise<{ error: string | null; plugins: PluginReferences[] }> {
	try {
		const res = await fetch(`/api/v1/modes/${encodeURIComponent(id)}`, { method: 'DELETE' });
		const said = (await res.json().catch(() => null)) as {
			error?: unknown;
			plugins?: PluginReferences[];
		} | null;
		if (res.ok) return { error: null, plugins: said?.plugins ?? [] };
		return {
			error:
				res.status === 401 || res.status === 403
					? "You aren't allowed to change this."
					: typeof said?.error === 'string'
						? said.error
						: `homeCore said no (${res.status}).`,
			plugins: []
		};
	} catch {
		return { error: 'homeCore is not answering.', plugins: [] };
	}
}

/** Changes one device: its name (a person's override), room, or name in rules. */
export const patchDevice = (id: string, body: Record<string, unknown>) =>
	call('PATCH', one(id), body);

/** Any call to homeCore: null when done, else what went wrong. */
export { call as deviceCall };
