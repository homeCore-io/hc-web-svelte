/**
 * Settings' changes to house facts, which are homeCore's (M1): room names,
 * new rooms, a device's name and room. homeCore announces each one (H2), so
 * every open screen — this one included — updates from its event stream.
 *
 * Each answers `null` when done, or what went wrong, in words for a person.
 */
import type { AlertIgnore, AlertRule, RuleTry } from './alerts.js';

async function send(method: string, path: string, body: unknown): Promise<string | null> {
	let res: Response;
	try {
		res = await fetch(`/api/v1${path}`, {
			method,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	} catch {
		return 'homeCore is not answering.';
	}
	if (res.ok) return null;
	if (res.status === 401 || res.status === 403) return "You aren't allowed to change this.";
	const said = (await res.json().catch(() => ({}))) as { error?: unknown };
	return typeof said.error === 'string' ? said.error : `homeCore said no (${res.status}).`;
}

const room = (id: string) => `/areas/${encodeURIComponent(id)}`;
const device = (id: string) => `/devices/${encodeURIComponent(id)}`;

/** A room with the name as typed (D10); an existing room by that name is reused. */
export const createRoom = (name: string) => send('POST', '/areas', { name });

/** Rename a room; its id, devices and everything keyed by it stay (H1). */
export async function renameRoom(id: string, name: string): Promise<string | null> {
	const err = await send('PATCH', room(id), { name });
	return err !== null && /already/i.test(err) ? 'Another room already has that name.' : err;
}

export const renameDevice = (id: string, name: string) => send('PATCH', device(id), { name });

/** Put a device in a room by its name as typed, or in none. */
export const moveDevice = (id: string, roomName: string | null) =>
	send('PATCH', device(id), { area: roomName });

// ---- alert time rules (C9, H4) ----

export async function alertRules(): Promise<AlertRule[] | null> {
	try {
		const res = await fetch('/api/v1/alert-rules');
		return res.ok ? ((await res.json()) as AlertRule[]) : null;
	} catch {
		return null;
	}
}

export const createAlertRule = (rule: Omit<AlertRule, 'id'>) => send('POST', '/alert-rules', rule);
export const saveAlertRule = (rule: AlertRule) =>
	send('PUT', `/alert-rules/${encodeURIComponent(rule.id)}`, rule);
/** Try a rule, saved or a draft, against the house now; a string says why it couldn't. */
export async function tryAlertRule(
	rule: Omit<AlertRule, 'id'>
): Promise<{ would_raise: boolean; devices: RuleTry[] } | string> {
	let res: Response;
	try {
		res = await fetch('/api/v1/alert-rules/try', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(rule)
		});
	} catch {
		return 'homeCore is not answering.';
	}
	if (res.status === 404 || res.status === 405)
		return 'This homeCore is too old to try a rule. Update it to 0.3.18 or later.';
	if (res.status === 401 || res.status === 403) return "You aren't allowed to try rules.";
	const said = (await res.json().catch(() => ({}))) as {
		error?: unknown;
		would_raise?: boolean;
		devices?: RuleTry[];
	};
	if (!res.ok)
		return typeof said.error === 'string' ? said.error : `homeCore said no (${res.status}).`;
	return { would_raise: !!said.would_raise, devices: said.devices ?? [] };
}

export const deleteAlertRule = (id: string) =>
	send('DELETE', `/alert-rules/${encodeURIComponent(id)}`, {});

/** An automation a rule starts, and whether it has another trigger to run on. */
export interface RuleStarts {
	id: string;
	name: string;
	enabled: boolean;
	keeps_running: boolean;
}

/** What deleting a rule would touch; null when this homeCore can't say. */
export async function alertRuleStarts(id: string): Promise<RuleStarts[] | null> {
	try {
		const res = await fetch(`/api/v1/alert-rules/${encodeURIComponent(id)}/automations`);
		return res.ok ? ((await res.json()) as RuleStarts[]) : null;
	} catch {
		return null;
	}
}

export interface Deleted {
	deleted: { id: string; name: string }[];
	disabled: { id: string; name: string }[];
	kept: { id: string; name: string }[];
}

/**
 * Delete a rule that starts automations: they go too (`delete`), or stay
 * turned off (`disable`). One with another trigger keeps running on it.
 */
export async function deleteAlertRuleWith(
	id: string,
	automations: 'delete' | 'disable'
): Promise<Deleted | string> {
	let res: Response;
	try {
		res = await fetch(`/api/v1/alert-rules/${encodeURIComponent(id)}?automations=${automations}`, {
			method: 'DELETE'
		});
	} catch {
		return 'homeCore is not answering.';
	}
	if (res.status === 204) return { deleted: [], disabled: [], kept: [] };
	if (res.ok) return (await res.json()) as Deleted;
	if (res.status === 401 || res.status === 403) return "You aren't allowed to change this.";
	const said = (await res.json().catch(() => ({}))) as { error?: unknown };
	return typeof said.error === 'string' ? said.error : `homeCore said no (${res.status}).`;
}

// ---- seen and ignored (homeCore 0.1.81) ----

/** Say an alert has been seen; it stays until it clears. */
export const acknowledgeAlert = (id: string) =>
	send('POST', `/alerts/${encodeURIComponent(id)}/acknowledge`, {});

/** What's ignored; null when this homeCore can't ignore alerts. */
export async function alertIgnores(): Promise<AlertIgnore[] | null> {
	try {
		const res = await fetch('/api/v1/alert-ignores');
		return res.ok ? ((await res.json()) as AlertIgnore[]) : null;
	} catch {
		return null;
	}
}
export const ignoreAlerts = (ignore: Omit<AlertIgnore, 'id'>) =>
	send('POST', '/alert-ignores', ignore);
export const unignore = (id: string) =>
	send('DELETE', `/alert-ignores/${encodeURIComponent(id)}`, {});

/** Delete a room; its devices are left in no room. */
/**
 * Room on or Room off (homeCore v0.1.103 and on): every light in the room at
 * once. Room off keeps how they were, and Room on puts that back. Answers the
 * lights homeCore sent a command to, or what went wrong.
 */
export async function roomPower(
	id: string,
	on: boolean
): Promise<{ error: string | null; lights: string[] }> {
	let res: Response;
	try {
		res = await fetch(`/api/v1${room(id)}/${on ? 'on' : 'off'}`, { method: 'POST' });
	} catch {
		return { error: 'homeCore is not answering.', lights: [] };
	}
	const said = (await res.json().catch(() => ({}))) as { error?: unknown; lights?: unknown };
	if (res.ok) {
		const lights = Array.isArray(said.lights)
			? said.lights.filter((l): l is string => typeof l === 'string')
			: [];
		return { error: null, lights };
	}
	if (res.status === 401 || res.status === 403)
		return { error: "You aren't allowed to do that here.", lights: [] };
	if ((res.status === 404 || res.status === 405) && typeof said.error !== 'string')
		return { error: "This homeCore can't switch a whole room yet.", lights: [] };
	return {
		error: typeof said.error === 'string' ? said.error : `homeCore said no (${res.status}).`,
		lights: []
	};
}

export const deleteRoom = (id: string) => send('DELETE', room(id), {});

/**
 * Merge a room into another (H1): its devices move, its names become the
 * other's aliases (so a plugin still saying the old name lands there), and
 * the UI server points what it keeps about the room at the other one.
 */
export async function mergeRoom(id: string, into: string): Promise<string | null> {
	const err = await send('POST', `${room(id)}/merge`, { into });
	if (err) return err;
	try {
		const res = await fetch('/ui/rooms/merged', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ from: id, into })
		});
		if (res.ok) return null;
		const said = (await res.json().catch(() => ({}))) as { error?: string };
		return `Merged, but pages still mention the old room: ${said.error ?? res.status}`;
	} catch {
		return 'Merged, but pages still mention the old room: the UI server is not answering.';
	}
}
