/**
 * What uses a device, and using another in its place (homeCore 0.3.28; the
 * plugins whose own settings name it since 0.3.29).
 *
 * homeCore lists every place it holds that names a device (`GET
 * /devices/{id}/uses`): automations, scenes, alert rules, alert ignores,
 * helper groups and thresholds, rotations. `POST /devices/{id}/replace-with`
 * points all of them at another device, one way; its `/preview` says what
 * that would change, what is left to change by hand (scripts, expressions,
 * MQTT topics) and what the new device lacks. The app's own documents follow
 * through `/ui/devices/replaced`.
 *
 * A plugin that keeps other plugins' device ids (a thermostat's sensor, a
 * bridge's shared devices) says so to homeCore, which lists those places
 * under `plugins` and asks the plugin to change them. One that is stopped or
 * does not answer is named as not asked, never left out. `count` stays what
 * homeCore itself holds; `plugin_count` is beside it.
 *
 * The calls, and the words a screen says about their answers.
 */
import { kindOf } from './card.js';
import { displayName, type CoreDevice } from './devices.js';
import { pluginLabel } from './inventory.js';
import { removedLabel } from './removedDevices.js';

export const REPLACE_SINCE = '0.3.28';
/** Where replacing a device is explained. */
export const REPLACE_HELP = 'https://homecore.io/docs/devices/overview#replacing-a-device';

export type Part = 'trigger' | 'condition' | 'action' | 'rule';
export type HandKind = 'script' | 'expression' | 'mqtt_topic' | 'text';

export interface ByHand {
	part: Part;
	kind: HandKind;
	field: string;
}
export interface AutomationUse {
	id: string;
	name: string;
	enabled: boolean;
	parts: Part[];
	deleted: boolean;
	by_hand?: ByHand[];
	turns_on?: boolean;
}
export interface SceneUse {
	id: string;
	name: string;
	has_both?: boolean;
}
export interface AlertRuleUse {
	id: string;
	name: string;
	enabled: boolean;
	attribute: string;
	as: 'device' | 'mode';
	deleted: boolean;
	turns_on?: boolean;
}
export interface IgnoreUse {
	id: string;
	kind?: string | null;
	until?: string | null;
	note?: string | null;
}
export interface HelperUse {
	id: string;
	name: string;
	role: 'group_member' | 'threshold_source';
	attribute: string;
	deleted: boolean;
}
export interface Named {
	id: string;
	name: string;
}

/** The places homeCore holds that name a device. */
export interface Places {
	automations: AutomationUse[];
	scenes: SceneUse[];
	alert_rules: AlertRuleUse[];
	alert_ignores: IgnoreUse[];
	helpers: HelperUse[];
	rotations: Named[];
}
/** One place in a plugin's own settings that names a device. */
export interface PluginReference {
	id: string;
	device_id: string;
	where: string;
	attribute?: string;
	access?: 'read' | 'set';
	action?: string;
}
/** What one plugin says it names, or why it could not be asked. */
export interface PluginReferences {
	plugin_id: string;
	asked: boolean;
	reason?: string | null;
	references: PluginReference[];
}
/** One place in a plugin's settings, before or after a replacement. */
export interface PluginPlace {
	id: string;
	where: string;
	result: 'changed' | 'would_change' | 'unchanged' | 'refused' | 'not_allowed';
	reason?: string | null;
	/** Something to know about a place that changed: the old switch could not be turned off. */
	note?: string | null;
	attribute?: string;
	access?: 'read' | 'set';
	action?: string;
}
export interface PluginPlaces {
	plugin_id: string;
	asked: boolean;
	reason?: string | null;
	places: PluginPlace[];
}

export interface DeviceUses extends Places {
	device_id: string;
	exists: boolean;
	name: string | null;
	/** The places homeCore itself holds. Plugins' are in `plugin_count`. */
	count: number;
	by_hand_count: number;
	/** Since homeCore 0.3.29. */
	plugins?: PluginReferences[];
	plugin_count?: number;
}

export interface HandItem extends ByHand {
	automation: Named;
}
export interface Problem {
	problem: 'missing' | 'read_only' | 'different';
	what: 'attribute' | 'action';
	name: string;
	blocks: boolean;
	message: string;
	used_by: { kind: string; id: string; name: string }[];
}
export interface NameChange {
	before: string | null;
	after: string | null;
	canonical_before: string | null;
	canonical_after: string | null;
}
export interface Names {
	from: NameChange;
	to: NameChange;
	note?: string | null;
}
export interface RoomChange {
	from: string | null;
	/** Where the old device is afterwards: out of a room a person put it in. */
	from_after?: string | null;
	to_before: string | null;
	to_after: string | null;
	flags: string[];
	note?: string | null;
}
export interface Preview {
	from: { device_id: string; exists: boolean; name: string | null };
	to: { device_id: string; name: string };
	changes: Places;
	count: number;
	by_hand: HandItem[];
	names: Names;
	room: RoomChange;
	compatibility: Problem[];
	blocked: boolean;
	/** What each plugin would do in its own settings. Since homeCore 0.3.29. */
	plugins?: PluginPlaces[];
	plugin_count?: number;
}
export interface Failed {
	step: string;
	/** The plugin, for a `plugin` step. */
	plugin_id?: string | null;
	id?: string | null;
	name?: string | null;
	error: string;
}
export interface Replaced {
	from: Preview['from'];
	to: Preview['to'];
	changed: {
		automations: Named[];
		rotations: Named[];
		scenes: Named[];
		alert_rules: Named[];
		alert_ignores: { id: string }[];
		helpers: Named[];
		name: boolean;
		room: boolean;
	};
	count: number;
	by_hand: HandItem[];
	failed: Failed[];
	names: Names;
	complete: boolean;
	plugins?: PluginPlaces[];
	plugin_count?: number;
}
export interface ReplaceBody {
	to: string;
	take_name: boolean;
	take_room: boolean;
	accept_missing: boolean;
}

/** What deleting a device also tidied (`DELETE /devices/{id}`'s `cleaned`). */
export interface Cleaned {
	scenes?: { id: string; name: string; left_empty?: boolean }[];
	alert_rules?: { id: string; name: string; turned_off?: boolean }[];
	alert_ignores?: { id: string }[];
	helpers?: { id: string; name: string; role: HelperUse['role']; left_empty?: boolean }[];
	failed?: Failed[];
}

export type Answer<T> =
	| { ok: true; data: T }
	/** `said`: what homeCore sent with its refusal, when that was JSON. */
	| { ok: false; error: string; status?: number; said?: unknown };

async function call<T>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
	let res: Response;
	try {
		res = await fetch(path, {
			method,
			headers: body === undefined ? undefined : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch {
		return { ok: false, error: 'homeCore is not answering.' };
	}
	const said = (await res.json().catch(() => null)) as { error?: unknown } | null;
	if (res.ok) return { ok: true, data: said as T };
	return {
		ok: false,
		status: res.status,
		said,
		error:
			typeof said?.error === 'string'
				? said.error
				: res.status === 401 || res.status === 403
					? "You aren't allowed to change this."
					: `homeCore said no (${res.status}).`
	};
}

const one = (id: string) => `/api/v1/devices/${encodeURIComponent(id)}`;

export const loadUses = (id: string) => call<DeviceUses>('GET', `${one(id)}/uses`);

/** The sentence with the names homeCore or a plugin put in backticks set apart, to show as code. */
export const codeBits = (message: string) =>
	message
		.split('`')
		.map((text, i) => ({ text, code: i % 2 === 1 }))
		.filter((b) => b.text);
export const previewReplace = (id: string, body: ReplaceBody) =>
	call<Preview>('POST', `${one(id)}/replace-with/preview`, body);
export const replaceWith = (id: string, body: ReplaceBody) =>
	call<Replaced>('POST', `${one(id)}/replace-with`, body);
/** Delete one device; the answer says which rules it turned off and what it tidied. */
export const deleteOne = (id: string, mayStayOn = false) =>
	call<{
		affected_rules?: string[];
		cleaned?: Cleaned;
		plugins?: PluginReferences[];
		turned_off?: TurnedOff;
	}>('DELETE', `${one(id)}${mayStayOn ? '?may_stay_on=true' : ''}`);

/** Whether a switch a plugin controls was turned off before it was deleted. From homeCore 0.3.29. */
export interface TurnedOff {
	sent: boolean;
	confirmed: boolean;
	reason?: string;
}

/**
 * A device homeCore did not delete, because a plugin switches it and it may
 * still be on (409 `may_still_be_on`). From homeCore 0.3.29.
 */
export interface MayStillBeOn {
	device_id: string;
	name: string;
	reason: string;
	off_sent?: boolean;
	controlled_by: { plugin_id: string; where: string }[];
}

/** homeCore's refusal, when it is that one. */
export function mayStillBeOn(said: unknown): MayStillBeOn | null {
	const s = said as Partial<MayStillBeOn> & { code?: unknown };
	return s && s.code === 'may_still_be_on' && typeof s.device_id === 'string'
		? {
				device_id: s.device_id,
				name: typeof s.name === 'string' ? s.name : s.device_id,
				reason: typeof s.reason === 'string' ? s.reason : 'homeCore could not tell',
				off_sent: s.off_sent === true,
				controlled_by: Array.isArray(s.controlled_by) ? s.controlled_by : []
			}
		: null;
}

/** The second question: delete what may still be on all the same? */
export function stillOnQuestion(list: MayStillBeOn[]): { title: string; lost: string[] } {
	const one = list.length === 1;
	const lost = list.map((d) => {
		const by = d.controlled_by.map((c) => `${pluginLabel(c.plugin_id)} (${c.where})`).join(', ');
		const why = d.reason.replace(/^./, (c) => c.toUpperCase());
		return `${one ? '' : `${d.name}: `}${by || 'A plugin'} switches it. ${why}.`;
	});
	lost.push(
		`Once ${one ? 'it is' : 'they are'} deleted, nothing in homeCore can turn ${one ? 'it' : 'them'} off.`,
		`Check that ${one ? 'it is' : 'they are'} off before you go on.`
	);
	return {
		title: one ? `${list[0]!.name} may still be on` : `${list.length} devices may still be on`,
		lost
	};
}

/**
 * For the question before a delete: the switches that are on and that a
 * plugin says it turns on and off. homeCore turns those off first.
 * `on`: each device's `on` as it is now, by id.
 */
export function offFirstLines(
	plugins: PluginReferences[] | undefined,
	on: Record<string, unknown>,
	many = false
): string[] {
	const out: string[] = [];
	for (const p of plugins ?? []) {
		const sets = p.references.filter(
			(r) => r.access === 'set' && r.attribute === 'on' && on[r.device_id] === true
		);
		if (!sets.length) continue;
		const label = pluginLabel(p.plugin_id);
		const n = new Set(sets.map((r) => r.device_id)).size;
		out.push(
			many
				? `${n === 1 ? 'One of them is' : `${n} of them are`} on, and ${label} switches ${n === 1 ? 'it' : 'them'}. homeCore turns ${n === 1 ? 'it' : 'each'} off first, then deletes it.`
				: `It is on, and ${label} switches it (${sets.map((r) => r.where).join('; ')}). homeCore turns it off first, then deletes it.`
		);
	}
	return out;
}

/** What became of turning it off, for the lines shown after a delete. */
export function turnedOffLine(t: TurnedOff | undefined, name = 'It'): string[] {
	if (!t) return [];
	return [
		t.confirmed
			? `${name} was turned off first.`
			: `${name} may still be on: ${t.reason ?? 'homeCore could not tell'}. Check it by hand.`
	];
}

/**
 * The app's own documents follow a replacement homeCore made: favorites,
 * cards, a room's sources. Null when done, else what went wrong. Safe to
 * send again.
 */
export async function followReplaced(from: string, to: string): Promise<string | null> {
	const res = await call<{ changed: number }>('POST', '/ui/devices/replaced', { from, to });
	if (res.ok) return null;
	return res.error === 'homeCore is not answering.' && res.status === undefined
		? 'The app is not answering.'
		: res.error;
}

// ---- words ----

const plural = (n: number, one: string, many = `${one}s`) =>
	n === 1 ? `1 ${one}` : `${n} ${many}`;

const PART: Record<Part, string> = {
	trigger: 'starts it',
	condition: 'checks it',
	action: 'acts on it',
	rule: 'names it'
};
const HAND: Record<HandKind, string> = {
	script: 'a script',
	expression: 'an expression',
	mqtt_topic: 'an MQTT topic',
	text: 'some text'
};

/** How an automation uses the device: "Starts it, acts on it". */
export function partsText(a: Pick<AutomationUse, 'parts' | 'deleted' | 'by_hand'>): string {
	const said = a.parts.map((p) => PART[p]);
	if (said.length === 0 && a.by_hand?.length) {
		const kinds = [...new Set(a.by_hand.map((h) => HAND[h.kind]))];
		return `Names it in ${kinds.join(' and ')}`;
	}
	const s = said.join(', ');
	return s ? s[0]!.toUpperCase() + s.slice(1) : 'Names it';
}

/** One thing to change by hand: "Porch light: a script in an action". */
export function handText(h: HandItem): string {
	const where =
		h.part === 'trigger'
			? 'in a trigger'
			: h.part === 'condition'
				? 'in a condition'
				: h.part === 'action'
					? 'in an action'
					: 'of the automation';
	return `${HAND[h.kind]} ${where}`;
}

/** An alert kind as a person reads it: `low_battery` → "low battery". */
const spaced = (s: string) => s.replace(/_/g, ' ');

export function ignoreText(i: IgnoreUse, day: (iso: string) => string = (x) => x): string {
	let s = i.kind ? `Ignores its ${spaced(i.kind)} alerts` : 'Ignores its alerts';
	if (i.until) s += ` until ${day(i.until)}`;
	if (i.note) s += `: ${i.note}`;
	return s;
}

export function helperText(h: Pick<HelperUse, 'role' | 'attribute'>): string {
	return h.role === 'group_member'
		? `Group, counts its ${spaced(h.attribute)}`
		: `Threshold, follows its ${spaced(h.attribute)}`;
}

/** One row of a "used by" list. */
export interface UseRow {
	key: string;
	name: string;
	href?: string;
	/** What it is: "Automation", "Scene". */
	kind: string;
	/** How it uses the device, or what will happen to it. */
	note?: string;
	/** Off, or removed from under it. */
	muted?: boolean;
}
export interface UseGroup {
	heading: string;
	rows: UseRow[];
}

const enc = encodeURIComponent;

/** Everything that names a device, grouped as a screen lists it; empty groups left out. */
export function useGroups(p: Places, day?: (iso: string) => string): UseGroup[] {
	const groups: UseGroup[] = [
		{
			heading: 'Automations',
			rows: p.automations.map((a) => ({
				key: `a:${a.id}`,
				name: a.name,
				href: `/settings/automations/${enc(a.id)}`,
				kind: 'Automation',
				note:
					partsText(a) +
					(a.parts.length > 0 && a.by_hand?.length ? ', and names it in text' : '') +
					(a.turns_on ? '. Turns on again' : !a.enabled ? '. Off' : ''),
				muted: !a.enabled
			}))
		},
		{
			heading: 'Scenes',
			rows: p.scenes.map((s) => ({
				key: `s:${s.id}`,
				name: s.name,
				href: `/settings/scenes/${enc(s.id)}`,
				kind: 'Scene',
				note: s.has_both ? 'Already sets the new device, and keeps that' : undefined
			}))
		},
		{
			heading: 'Alert rules',
			rows: p.alert_rules.map((r) => ({
				key: `r:${r.id}`,
				name: r.name,
				href: '/settings/alerts',
				kind: 'Alert rule',
				note:
					(r.as === 'mode' ? 'Only while it is on' : `Watches its ${spaced(r.attribute)}`) +
					(r.turns_on ? '. Turns on again' : !r.enabled ? '. Off' : ''),
				muted: !r.enabled
			}))
		},
		{
			heading: 'Ignored alerts',
			rows: p.alert_ignores.map((i) => ({
				key: `i:${i.id}`,
				name: ignoreText(i, day),
				href: '/settings/alerts',
				kind: 'Ignore'
			}))
		},
		{
			heading: 'Helpers',
			rows: p.helpers.map((h) => ({
				key: `h:${h.id}`,
				name: h.name,
				href: `/settings/devices/${enc(h.id)}`,
				kind: 'Helper',
				note: helperText(h)
			}))
		},
		{
			heading: 'Rotations',
			rows: p.rotations.map((r) => ({
				key: `o:${r.id}`,
				name: r.name,
				href: `/settings/rotations/${enc(r.id)}`,
				kind: 'Rotation',
				note: 'Plays on it'
			}))
		}
	];
	return groups.filter((g) => g.rows.length > 0);
}

// ---- plugins' own settings ----

/** How a plugin's place uses the device: "Reads its temperature". */
export function placeUse(p: Pick<PluginReference, 'attribute' | 'access' | 'action'>): string {
	if (p.attribute === 'on' && p.access === 'set') return 'Turns it on and off';
	if (p.attribute) return `${p.access === 'set' ? 'Sets' : 'Reads'} its ${spaced(p.attribute)}`;
	if (p.action) return `Runs its ${spaced(p.action)}`;
	return '';
}

/** Why a plugin could not be asked, as a sentence: "It is stopped." */
const whyNot = (reason?: string | null) => {
	const r = (reason ?? '').trim().replace(/\.$/, '');
	return r ? `${r[0]!.toUpperCase()}${r.slice(1)}.` : '';
};

const notAskedRow = (p: { plugin_id: string; reason?: string | null }, after: boolean): UseRow => ({
	key: `p:${p.plugin_id}:not-asked`,
	name: 'Could not be asked',
	href: `/settings/plugins/${enc(p.plugin_id)}`,
	kind: 'Plugin',
	note: `${whyNot(p.reason)} Its settings may still name ${after ? 'the old device' : 'this device'}.`.trim(),
	muted: true
});

/** The places plugins' own settings name a device, one group per plugin. */
export function pluginUseGroups(plugins: PluginReferences[] | undefined): UseGroup[] {
	return (plugins ?? [])
		.map((p) => ({
			heading: pluginLabel(p.plugin_id),
			rows: p.asked
				? p.references.map((r, i) => ({
						key: `p:${p.plugin_id}:${r.id}:${r.device_id}:${i}`,
						name: r.where,
						href: `/settings/plugins/${enc(p.plugin_id)}`,
						kind: 'Plugin',
						note: placeUse(r) || undefined
					}))
				: [notAskedRow(p, false)]
		}))
		.filter((g) => g.rows.length > 0);
}

/**
 * What plugins would do, or did, in their own settings, one group per
 * plugin. Before (`done` false): every place with what will happen to it.
 * After: the places that changed; the rest are in the result's `failed`.
 */
export function pluginChangeGroups(plugins: PluginPlaces[] | undefined, done: boolean): UseGroup[] {
	return (plugins ?? [])
		.map((p) => {
			const rows: UseRow[] = [];
			if (!p.asked && !done) rows.push(notAskedRow(p, true));
			p.places.forEach((x, i) => {
				const stays = x.result === 'refused' || x.result === 'not_allowed';
				if (done ? x.result !== 'changed' : x.result === 'unchanged') return;
				rows.push({
					key: `p:${p.plugin_id}:${x.id}:${i}`,
					name: x.where,
					href: `/settings/plugins/${enc(p.plugin_id)}`,
					kind: 'Plugin',
					note: stays
						? `Stays as it is: ${x.reason ?? 'the plugin will not change it'}`
						: [placeUse(x), x.note].filter(Boolean).join('. ') || undefined,
					muted: stays
				});
			});
			return { heading: pluginLabel(p.plugin_id), rows };
		})
		.filter((g) => g.rows.length > 0);
}

/** How many places in plugins' settings would change, or changed. */
export const pluginPlaceCount = (plugins: PluginPlaces[] | undefined, done: boolean) =>
	(plugins ?? []).reduce(
		(n, p) => n + p.places.filter((x) => x.result === (done ? 'changed' : 'would_change')).length,
		0
	);

/** Several devices' plugin answers as one: each plugin once, each place once. */
export function mergePlugins(all: (PluginReferences[] | undefined)[]): PluginReferences[] {
	const by: Record<string, PluginReferences> = {};
	for (const list of all)
		for (const p of list ?? []) {
			const had = by[p.plugin_id];
			if (!had) {
				by[p.plugin_id] = { ...p, references: [...p.references] };
				continue;
			}
			// Asked for one device and not for another: what it said stands, and so does the doubt.
			had.asked &&= p.asked;
			had.reason ??= p.reason;
			for (const r of p.references)
				if (!had.references.some((x) => x.id === r.id && x.device_id === r.device_id))
					had.references.push(r);
		}
	return Object.values(by);
}

/**
 * What a deletion means for the plugins that name the device, one sentence
 * per plugin: they keep its id, and nobody changes that for them.
 */
export function pluginLines(
	plugins: PluginReferences[] | undefined,
	many = false,
	gone = false
): string[] {
	const it = many ? 'them' : 'it';
	const out: string[] = [];
	for (const p of plugins ?? []) {
		const label = pluginLabel(p.plugin_id);
		if (p.references.length) {
			const where = [...new Set(p.references.map((r) => r.where))].join('; ');
			out.push(
				gone
					? `${label} still names ${it}: ${where}. Give ${p.references.length === 1 ? 'that' : 'those'} another device in the plugin, or use another device in its place.`
					: `${label} names ${it} in its own settings (${where}) and will keep doing so. Deleting does not change a plugin's settings.`
			);
		}
		if (!p.asked)
			out.push(
				`${label} could not be asked whether it names ${it}. ${whyNot(p.reason)} Its settings may still name ${it}.`.replace(
					/\s+/g,
					' '
				)
			);
	}
	return out;
}

export const placeCount = (p: Places) =>
	p.automations.length +
	p.scenes.length +
	p.alert_rules.length +
	p.alert_ignores.length +
	p.helpers.length +
	p.rotations.length;

/**
 * What several devices' uses come to, each place once: for a question asked
 * about all of them together.
 */
export function mergeUses(all: DeviceUses[]): DeviceUses {
	if (all.length === 1) return all[0]!;
	const once = <T extends { id: string }>(pick: (u: DeviceUses) => T[]): T[] => {
		const seen: Record<string, T> = {};
		for (const u of all) for (const x of pick(u)) seen[x.id] ??= x;
		return Object.values(seen);
	};
	// An automation may name one in a field and another only in text: the field counts.
	const automations: Record<string, AutomationUse> = {};
	for (const u of all)
		for (const a of u.automations) {
			const had = automations[a.id];
			automations[a.id] = had ? { ...had, parts: [...new Set([...had.parts, ...a.parts])] } : a;
		}
	// A helper can follow two of them, each in its own way: one row each.
	const helpers: Record<string, HelperUse> = {};
	for (const u of all) for (const h of u.helpers) helpers[`${h.id} ${h.role}`] ??= h;
	const merged: Places = {
		automations: Object.values(automations),
		scenes: once((u) => u.scenes),
		alert_rules: once((u) => u.alert_rules),
		alert_ignores: once((u) => u.alert_ignores),
		helpers: Object.values(helpers),
		rotations: once((u) => u.rotations)
	};
	return {
		device_id: '',
		exists: all.some((u) => u.exists),
		name: null,
		// As homeCore counts: an automation that names one only in text is not a place it changes.
		count:
			placeCount(merged) -
			merged.automations.filter((a) => a.parts.length === 0 && !a.deleted).length,
		by_hand_count: all.reduce((n, u) => n + u.by_hand_count, 0),
		...merged,
		plugins: mergePlugins(all.map((u) => u.plugins)),
		plugin_count: all.reduce((n, u) => n + (u.plugin_count ?? 0), 0)
	};
}

/**
 * What deleting a device will do to what uses it, for the question asked
 * first. `many`: the question is about several devices, so "them".
 */
export function deleteLists(
	u: DeviceUses,
	many = false,
	on: Record<string, unknown> = {}
): { lost: string[]; lists: UseGroup[] } {
	const it = many ? 'them' : 'it';
	const lost: string[] = offFirstLines(u.plugins, on, many);
	const structural = u.automations.filter((a) => a.parts.length > 0);
	if (structural.length)
		lost.push(
			`${plural(structural.length, 'automation')} that ${structural.length === 1 ? 'names' : 'name'} ${it} ${structural.length === 1 ? 'is' : 'are'} turned off until someone changes ${structural.length === 1 ? 'it' : 'them'}.`
		);
	if (u.scenes.length) lost.push(`${plural(u.scenes.length, 'scene')} will no longer set ${it}.`);
	if (u.alert_rules.length)
		lost.push(
			`${plural(u.alert_rules.length, 'alert rule')} will stop watching ${it}. One that watches nothing else is turned off.`
		);
	if (u.alert_ignores.length)
		lost.push(`${plural(u.alert_ignores.length, 'ignored alert')} about ${it} will be removed.`);
	const groups = u.helpers.filter((h) => h.role === 'group_member').length;
	const thresholds = u.helpers.length - groups;
	if (groups)
		lost.push(`${plural(groups, 'group')} will lose ${it} as ${many ? 'members' : 'a member'}.`);
	if (thresholds)
		lost.push(`${plural(thresholds, 'threshold')} will have nothing to follow until changed.`);
	if (u.rotations.length)
		lost.push(`${plural(u.rotations.length, 'rotation')} will have nothing to play on.`);
	lost.push(...pluginLines(u.plugins, many));
	return { lost, lists: [...useGroups(u), ...pluginUseGroups(u.plugins)] };
}

/**
 * What deleting several devices tidied, each place once (`DELETE /devices`
 * answers `cleaned` per device).
 */
export function mergeCleaned(by: Record<string, Cleaned> | undefined): Cleaned {
	const all = Object.values(by ?? {});
	const once = <T extends { id: string }>(pick: (c: Cleaned) => T[] | undefined): T[] => {
		const seen: Record<string, T> = {};
		// The last word on a place is the one after every device left it.
		for (const c of all) for (const x of pick(c) ?? []) seen[x.id] = { ...seen[x.id], ...x };
		return Object.values(seen);
	};
	return {
		scenes: once((c) => c.scenes),
		alert_rules: once((c) => c.alert_rules),
		alert_ignores: once((c) => c.alert_ignores),
		helpers: all
			.flatMap((c) => c.helpers ?? [])
			.filter((h, i, list) => list.findIndex((x) => x.id === h.id && x.role === h.role) === i),
		failed: all.flatMap((c) => c.failed ?? [])
	};
}

/**
 * What a deletion tidied, one sentence each, then what it left in plugins'
 * own settings. `many`: several devices went, so "them".
 */
export function cleanedLines(
	rules: string[],
	c: Cleaned | undefined,
	many = false,
	plugins?: PluginReferences[]
): string[] {
	const it = many ? 'them' : 'it';
	const out: string[] = [];
	if (rules.length)
		out.push(`Turned off ${plural(rules.length, 'automation')}: ${rules.join(', ')}.`);
	const scenes = c?.scenes ?? [];
	if (scenes.length) {
		const empty = scenes.filter((s) => s.left_empty).map((s) => s.name);
		out.push(
			`Removed ${it} from ${plural(scenes.length, 'scene')}: ${scenes.map((s) => s.name).join(', ')}.` +
				(empty.length ? ` Now empty: ${empty.join(', ')}.` : '')
		);
	}
	const alertRules = c?.alert_rules ?? [];
	const off = alertRules.filter((r) => r.turned_off);
	const kept = alertRules.filter((r) => !r.turned_off);
	if (off.length)
		out.push(
			`Turned off ${plural(off.length, 'alert rule')} that watched only ${it}: ${off.map((r) => r.name).join(', ')}.`
		);
	if (kept.length)
		out.push(
			`Removed ${it} from ${plural(kept.length, 'alert rule')}: ${kept.map((r) => r.name).join(', ')}.`
		);
	const ignores = c?.alert_ignores?.length ?? 0;
	if (ignores) out.push(`Removed ${plural(ignores, 'ignored alert')} about ${it}.`);
	for (const h of c?.helpers ?? [])
		out.push(
			h.role === 'threshold_source'
				? `${h.name} has nothing to follow until it is given another device.`
				: `Removed ${it} from the group ${h.name}${h.left_empty ? ', which is now empty' : ''}.`
		);
	for (const f of c?.failed ?? [])
		out.push(
			`${f.name ?? f.id ?? stepName(f.step)} still names ${many ? 'one of them' : 'it'}: ${f.error}`
		);
	out.push(...pluginLines(plugins, many, true));
	return out;
}

/**
 * What uses each of these devices, as one list. Asked a few at a time;
 * `error` is the first refusal, with `missed` how many went unanswered.
 */
export async function loadUsesOf(
	ids: string[]
): Promise<{ uses: DeviceUses; error: string | null; missed: number }> {
	const got: DeviceUses[] = [];
	let error: string | null = null;
	let missed = 0;
	for (let i = 0; i < ids.length; i += 6) {
		const answers = await Promise.all(ids.slice(i, i + 6).map((id) => loadUses(id)));
		for (const a of answers) {
			if (a.ok) got.push(a.data);
			else {
				error ??= a.error;
				missed++;
			}
		}
	}
	return { uses: mergeUses(got), error, missed };
}

const STEPS: Record<string, string> = {
	automations: 'Automations',
	rotations: 'Rotations',
	scenes: 'Scenes',
	alert_rules: 'Alert rules',
	alert_ignores: 'Ignored alerts',
	helpers: 'Helpers',
	name: 'Its name',
	room: 'Its room',
	plugin: 'Plugin settings'
};
export const stepName = (step: string) => STEPS[step] ?? step;

/**
 * Whether everything homeCore itself holds moved: what the app's own pages
 * wait for. A plugin that refused or could not be asked does not hold them
 * back; it is said, and trying again is for it.
 */
export const coreDone = (r: Pick<Replaced, 'failed'>) => r.failed.every((f) => f.step === 'plugin');

/** What was not changed, as a row: what it is, then why. */
export function failedText(f: Failed): { name: string; why: string } {
	if (f.step === 'plugin' && f.plugin_id) {
		const label = pluginLabel(f.plugin_id);
		// "could not be asked: it is stopped" reads as a sentence about the plugin.
		const error = f.error.replace(/^could not be asked: /, 'Could not be asked: ');
		return f.name
			? { name: f.name, why: `${label}: ${error}` }
			: { name: label, why: `${error}. Its settings may still name the old device.` };
	}
	return { name: f.name ?? f.id ?? stepName(f.step), why: `${stepName(f.step)}: ${f.error}` };
}

/** What a replacement changed, in one line: "3 automations, 1 scene and its name". */
export function changedText(r: Replaced): string {
	const c = r.changed;
	const parts = [
		c.automations.length ? plural(c.automations.length, 'automation') : '',
		c.scenes.length ? plural(c.scenes.length, 'scene') : '',
		c.alert_rules.length ? plural(c.alert_rules.length, 'alert rule') : '',
		c.alert_ignores.length ? plural(c.alert_ignores.length, 'ignored alert') : '',
		c.helpers.length ? plural(c.helpers.length, 'helper') : '',
		c.rotations.length ? plural(c.rotations.length, 'rotation') : '',
		pluginPlaceCount(r.plugins, true)
			? plural(pluginPlaceCount(r.plugins, true), 'plugin setting')
			: '',
		c.name ? 'its name' : '',
		c.room ? 'its room' : ''
	].filter(Boolean);
	if (parts.length === 0) return 'Nothing needed changing.';
	const last = parts.pop()!;
	return `Changed ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`;
}

/** A replacement's changes as the places it touched, for the result's links. */
/** What a replacement changed, by kind, each a link to where it can be looked over. */
export function changedGroups(r: Replaced): UseGroup[] {
	const rows = (
		heading: string,
		kind: string,
		list: Named[],
		href: (id: string) => string
	): UseGroup => ({
		heading,
		rows: list.map((x) => ({ key: `${kind}:${x.id}`, name: x.name, kind, href: href(x.id) }))
	});
	const c = r.changed;
	const ignores = c.alert_ignores.length;
	return [
		rows('Automations', 'Automation', c.automations, (id) => `/settings/automations/${enc(id)}`),
		rows('Scenes', 'Scene', c.scenes, (id) => `/settings/scenes/${enc(id)}`),
		rows('Alert rules', 'Alert rule', c.alert_rules, () => '/settings/alerts'),
		{
			heading: 'Ignored alerts',
			rows: ignores
				? [
						{
							key: 'ignores',
							name: `${plural(ignores, 'ignored alert')} now about the new device`,
							kind: 'Ignore',
							href: '/settings/alerts'
						}
					]
				: []
		},
		rows('Helpers', 'Helper', c.helpers, (id) => `/settings/devices/${enc(id)}`),
		rows('Rotations', 'Rotation', c.rotations, (id) => `/settings/rotations/${enc(id)}`)
	].filter((g) => g.rows.length > 0);
}

/** The name a device that may be gone goes by. */
export const whoName = (x: { device_id: string; name: string | null; exists?: boolean }) =>
	x.name ?? (x.exists === false ? removedLabel(x.device_id) : x.device_id);

// ---- choosing ----

export interface Candidates {
	heading: string;
	devices: CoreDevice[];
}

/**
 * The devices to use instead, likeliest first: those of the same kind (the
 * old one's room first, then by name), then every other device by name.
 * homeCore's own devices (modes, helpers) are offered only to each other.
 */
export function candidatesFor(
	from: CoreDevice | undefined,
	all: CoreDevice[],
	roomName: (d: CoreDevice) => string | undefined
): Candidates[] {
	const own = (d: CoreDevice) => !!d.plugin_id?.startsWith('core.');
	const others = all.filter(
		(d) => d.device_id !== from?.device_id && (!from || own(d) === own(from))
	);
	const byName = (a: CoreDevice, b: CoreDevice) => displayName(a).localeCompare(displayName(b));
	if (!from) return [{ heading: 'Devices', devices: others.sort(byName) }];
	const kind = kindOf(from);
	const room = roomName(from);
	const same = others
		.filter((d) => kindOf(d) === kind)
		.sort((a, b) => {
			const [ra, rb] = [roomName(a) === room ? 0 : 1, roomName(b) === room ? 0 : 1];
			return ra - rb || byName(a, b);
		});
	const rest = others.filter((d) => kindOf(d) !== kind).sort(byName);
	return [
		{ heading: 'Same kind of device', devices: same },
		{ heading: 'Other devices', devices: rest }
	].filter((g) => g.devices.length > 0);
}
