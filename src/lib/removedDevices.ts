/**
 * Devices removed from under an automation. When a device goes (deleted, or
 * its plugin uninstalled), homeCore rewrites every rule naming it: the id
 * becomes a `DELETED:<id>` placeholder, the rule is turned off with an
 * `error`, and an `automation` alert is raised (core 0.2.2). The way back is
 * `POST /automations/repoint` from the removed id to another device, which
 * turns the rules off for it back on — or deleting the rule.
 *
 * Kept small and apart from the rule editor's modules: the alert list uses it.
 */
import { displayName, type CoreDevice } from './devices.js';

export const PLACEHOLDER = 'DELETED:';

/** The removed device's id in a placeholder (`DELETED:hue_lamp` → `hue_lamp`), or null. */
export function removedId(v: unknown): string | null {
	if (typeof v !== 'string' || !v.startsWith(PLACEHOLDER)) return null;
	const id = v.slice(PLACEHOLDER.length);
	return id === '' ? null : id;
}

/** How a placeholder reads, wherever a device's name would be. */
export const removedLabel = (id: string) => `Removed device: ${id}`;

/**
 * The removed devices a rule names, by their own ids, each once: in its
 * fields (`device_id: "DELETED:…"`) and in its scripts (`device_state("DELETED:…")`).
 */
export function removedIn(rule: unknown): string[] {
	const out = new Set<string>();
	const walk = (v: unknown) => {
		if (typeof v === 'string') {
			const whole = removedId(v);
			if (whole) out.add(whole);
			else for (const m of v.matchAll(/"DELETED:([^"]+)"/g)) out.add(m[1]!);
			return;
		}
		if (Array.isArray(v)) v.forEach(walk);
		else if (v !== null && typeof v === 'object') Object.values(v).forEach(walk);
	};
	const r = (rule ?? {}) as Record<string, unknown>;
	walk([r.trigger, r.triggers, r.conditions, r.actions]);
	return [...out];
}

/** The devices to choose from instead, by room (rooms by name, "No room" last), then by name. */
export function choicesFor(
	all: CoreDevice[],
	roomName: (d: CoreDevice) => string | undefined,
	except?: string
): { room: string; devices: CoreDevice[] }[] {
	const groups = new Map<string, CoreDevice[]>();
	for (const d of all) {
		if (d.device_id === except) continue;
		const r = roomName(d) ?? 'No room';
		groups.set(r, [...(groups.get(r) ?? []), d]);
	}
	return [...groups.entries()]
		.sort(([a], [b]) => (a === 'No room' ? 1 : b === 'No room' ? -1 : a.localeCompare(b)))
		.map(([room, devices]) => ({
			room,
			devices: devices.sort((a, b) => displayName(a).localeCompare(displayName(b)))
		}));
}
