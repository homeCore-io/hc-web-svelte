/**
 * Alerts that share a cause, as one (N7): the automations a removed device
 * turned off, and one plugin's devices all gone quiet. homeCore raises one
 * alert each, which is right for a rule that fires on it, and wrong for a
 * person reading five cards that say the same thing.
 *
 * Also what the Alerts page draws above its list: how many of each kind,
 * where they come from, and how long they have been open. homeCore keeps no
 * history of alerts, so these count what is open now and nothing else.
 */
import { KIND_WORDS, type Alert, type AlertKind } from './alerts.js';

export type GroupType = 'removed' | 'offline';

export interface AlertGroup {
	type: GroupType;
	/** Stable while the cause lasts: `removed:<device>`, `offline:<plugin>`. */
	cause: string;
	/** The removed device's id, or the plugin's. */
	subject: string;
	members: Alert[];
}

export type Segment = { one: Alert[]; group?: undefined } | { group: AlertGroup; one?: undefined };

/** How many alike it takes: two automations off for one device; three devices of one plugin quiet. */
const AT_LEAST: Record<GroupType, number> = { removed: 2, offline: 3 };

/** What an alert shares with others like it, if anything. */
export function causeOf(a: Alert): { type: GroupType; cause: string; subject: string } | null {
	if (a.kind === 'automation' && a.device_id)
		return { type: 'removed', cause: `removed:${a.device_id}`, subject: a.device_id };
	if (a.kind === 'offline' && a.device_plugin_id)
		return {
			type: 'offline',
			cause: `offline:${a.device_plugin_id}`,
			subject: a.device_plugin_id
		};
	return null;
}

/**
 * The list in the order given, with alerts that share a cause drawn together
 * where the first of them stood. Alerts on their own stay in runs, so a run
 * is one list on the page.
 */
export function groupAlerts(list: Alert[]): Segment[] {
	const byCause = new Map<string, AlertGroup>();
	for (const a of list) {
		const c = causeOf(a);
		if (!c) continue;
		const g = byCause.get(c.cause);
		if (g) g.members.push(a);
		else byCause.set(c.cause, { ...c, members: [a] });
	}
	const out: Segment[] = [];
	const placed = new Set<string>();
	for (const a of list) {
		const c = causeOf(a);
		const g = c ? byCause.get(c.cause) : undefined;
		if (g && g.members.length >= AT_LEAST[g.type]) {
			if (placed.has(g.cause)) continue;
			placed.add(g.cause);
			out.push({ group: g });
			continue;
		}
		const last = out.at(-1);
		if (last?.one) last.one.push(a);
		else out.push({ one: [a] });
	}
	return out;
}

/** The automation's name out of its alert: "X is off: it used …" says X. */
export const automationName = (a: Alert) => a.message.split(' is off: ')[0] ?? a.message;

const RANK = { critical: 0, error: 1, warning: 2, info: 3 } as const;
/** The most serious of a group's members. */
export const worst = (members: Alert[]): Alert['severity'] =>
	members.reduce<Alert['severity']>(
		(w, a) => (RANK[a.severity] < RANK[w] ? a.severity : w),
		'info'
	);

export interface Share {
	id: string;
	label: string;
	count: number;
}
export interface AlertPicture {
	total: number;
	serious: number;
	unseen: number;
	kinds: Share[];
	sources: Share[];
	/** How long open, oldest bucket last; every bucket is there, empty or not. */
	ages: Share[];
}

const AGES: { id: string; label: string; under: number }[] = [
	{ id: 'hour', label: 'Under an hour', under: 3_600_000 },
	{ id: 'day', label: 'Under a day', under: 86_400_000 },
	{ id: 'week', label: 'Under a week', under: 7 * 86_400_000 },
	{ id: 'older', label: 'Longer', under: Infinity }
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const KIND_LABEL: Partial<Record<AlertKind, string>> = {
	rule: 'Alert rule',
	plugin: 'From a plugin',
	automation: 'Automation off',
	refused: 'Plugin refused',
	config: 'Config file'
};

/** What is open now, counted three ways. `sourceLabel` names a plugin id. */
export function pictureOf(
	list: Alert[],
	now: number,
	sourceLabel: (pluginId: string) => string
): AlertPicture {
	const count = (key: (a: Alert) => string, label: (id: string) => string): Share[] => {
		const m = new Map<string, number>();
		for (const a of list) m.set(key(a), (m.get(key(a)) ?? 0) + 1);
		return [...m]
			.map(([id, n]) => ({ id, label: label(id), count: n }))
			.sort((x, y) => y.count - x.count || x.label.localeCompare(y.label));
	};
	const age = (a: Alert) => {
		const ms = Math.max(0, now - Date.parse(a.raised_at));
		return (AGES.find((b) => ms < b.under) ?? AGES.at(-1)!).id;
	};
	const aged = new Map(count(age, (id) => id).map((s) => [s.id, s.count]));
	return {
		total: list.length,
		serious: list.filter((a) => a.severity === 'critical' || a.severity === 'error').length,
		unseen: list.filter((a) => !a.acknowledged).length,
		kinds: count(
			(a) => a.kind,
			(id) => KIND_LABEL[id as AlertKind] ?? cap(KIND_WORDS[id as AlertKind] ?? id)
		),
		sources: count(
			(a) => a.device_plugin_id ?? a.plugin_id ?? '',
			(id) => (id ? sourceLabel(id) : 'homeCore')
		),
		ages: AGES.map((b) => ({ id: b.id, label: b.label, count: aged.get(b.id) ?? 0 }))
	};
}
