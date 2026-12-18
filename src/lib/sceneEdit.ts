/**
 * Making a scene (A1): homeCore's own scenes set chosen devices to chosen
 * states (`Scene.states`: device id → attributes). What a scene can set on a
 * device comes from its schema — the attributes it says are writable — so
 * any plugin's devices can be in one.
 */
import { cap, kindOf, words } from './card.js';
import { swatchName } from './colours.js';
import type { CoreDevice } from './devices.js';
import { readingText } from './units.js';

/** How many settings an entry shows, and takes from the device, to begin with. */
export const FIRST = 3;

export interface Setting {
	attr: string;
	label: string;
	/** `colour`: CIE xy (`color_xy`); `rgb`: `color_rgb`, as the device reports it. */
	kind: 'bool' | 'range' | 'enum' | 'colour' | 'rgb';
	min?: number;
	max?: number;
	step?: number;
	unit?: string;
	options?: { value: string; label: string }[];
}

/**
 * The settings a scene can give a device, primary ones first; none for
 * sensors. The first few are what a new entry takes and what's shown at once;
 * `Infinity` gives them all.
 */
export function settingsOf(d: CoreDevice, max = FIRST): Setting[] {
	const attrs = d.schema?.attributes ?? {};
	const primary = d.schema?.primary ?? [];
	const rank = (a: string) => (primary.includes(a) ? primary.indexOf(a) : a === 'on' ? -1 : 100);
	const out: Setting[] = [];
	for (const [attr, spec] of Object.entries(attrs)) {
		if (!spec.writable || spec.category === 'config' || spec.category === 'diagnostic') continue;
		const label = spec.display_name ?? cap(words(attr));
		if (spec.kind === 'bool') out.push({ attr, label, kind: 'bool' });
		else if (spec.kind === 'color_xy')
			out.push({ attr, label: spec.display_name ?? 'Colour', kind: 'colour' });
		else if (spec.kind === 'color_rgb')
			out.push({ attr, label: spec.display_name ?? 'Colour', kind: 'rgb' });
		else if (
			(spec.kind === 'integer' || spec.kind === 'float' || spec.kind === 'color_temp') &&
			spec.min !== undefined &&
			spec.max !== undefined
		)
			out.push({
				attr,
				label,
				kind: 'range',
				min: spec.min,
				max: spec.max,
				step: spec.step ?? 1,
				unit: spec.unit
			});
		else if (spec.kind === 'enum' && spec.options?.length)
			out.push({
				attr,
				label,
				kind: 'enum',
				options: spec.options.map((o) =>
					typeof o === 'string'
						? { value: o, label: cap(words(o)) }
						: { value: o.value, label: o.label ?? cap(words(o.value)) }
				)
			});
	}
	return out.sort((a, b) => rank(a.attr) - rank(b.attr)).slice(0, max);
}

/**
 * A scene a plugin brings (a Hue scene): one a homeCore scene can run, by
 * its `activate` action.
 */
export const runsScene = (d: CoreDevice) =>
	kindOf(d) === 'scene' && (d.schema?.actions?.some((a) => a.id === 'activate') ?? false);

/** Its entry in a scene: run it. */
export const RUN_SCENE = { actions: [{ action: 'activate' }] };

/** Whether a device can be in a scene at all: a plugin's scene, or a device with settings. */
export const sceneable = (d: CoreDevice) =>
	runsScene(d) || (kindOf(d) !== 'scene' && settingsOf(d).length > 0);

const isColour = (s: Setting) => s.kind === 'colour' || s.kind === 'rgb';

/**
 * Whether a light shows a colour now rather than a white: its `color_mode`
 * says so (`xy`, `hs`, `rgb`). One that doesn't say, and has no colour
 * temperature to be in instead, is a colour light.
 */
function inColour(d: CoreDevice): boolean {
	const mode = d.attributes.color_mode;
	if (typeof mode === 'string' && mode !== '') return !['ct', 'color_temp', 'white'].includes(mode);
	return !d.schema?.attributes?.color_temp;
}

/** What the device is set to now, for the settings a scene can give it. */
export function stateNow(d: CoreDevice, settings = settingsOf(d)): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const s of settings) {
		const v = d.attributes[s.attr];
		if (v !== undefined && v !== null) out[s.attr] = v;
	}
	// A light's colour or its white, whichever it shows: both, and the bulb
	// takes whichever comes last. The colour is taken even when it isn't
	// among the first few settings, as it is what the light looks like.
	const colour = settingsOf(d, Infinity).find(isColour);
	if (colour) {
		const v = d.attributes[colour.attr];
		if (inColour(d) && v !== undefined && v !== null) {
			out[colour.attr] = v;
			delete out.color_temp;
		} else delete out[colour.attr];
	}
	// Off is off: a dimmer's last brightness, or a colour (which turns many
	// bulbs on), says nothing a scene should set.
	if (out.on === false) for (const k of Object.keys(out)) if (k !== 'on') delete out[k];
	return out;
}

/** A device's entry in words: "on · 30 %", "off". */
export function describeState(state: Record<string, unknown>, settings: Setting[]): string {
	if (isSteps(state)) {
		const n = stepsOf(state).length;
		return n === 1 ? 'one step' : `${n} steps, in order`;
	}
	if (state.on === false) return 'off';
	const parts = settings
		.filter((s) => s.attr !== 'on' && state[s.attr] !== undefined)
		.map((s) =>
			s.kind === 'range'
				? valueText(s, state[s.attr])
				: isColour(s)
					? (swatchName(state[s.attr]) ?? 'a colour').toLowerCase()
					: s.kind === 'bool'
						? // "not muted", not a bare "false".
							state[s.attr]
							? s.label.toLowerCase()
							: `not ${s.label.toLowerCase()}`
						: (s.options?.find((o) => o.value === state[s.attr])?.label ?? String(state[s.attr]))
		);
	return [state.on === true ? 'on' : '', ...parts].filter(Boolean).join(' · ') || 'as set';
}

/**
 * An entry with one more thing set. Setting anything but power turns it on;
 * off drops the rest. A colour and a colour temperature replace each other:
 * the bulb would take whichever came last.
 */
export function withSetting(
	cur: Record<string, unknown>,
	attr: string,
	value: unknown,
	settings: Setting[]
): Record<string, unknown> {
	const next = { ...cur, [attr]: value };
	if (attr !== 'on' && 'on' in next) next.on = true;
	if (attr === 'on' && value === false)
		for (const k of Object.keys(next)) if (k !== 'on') delete next[k];
	const colours = settings.filter(isColour).map((s) => s.attr);
	if (colours.includes(attr)) delete next.color_temp;
	if (attr === 'color_temp') for (const c of colours) delete next[c];
	return next;
}

/** A range setting's value in the person's units: "21 °C" set, "69.8 °F" shown. */
export function valueText(s: Setting, v: unknown): string {
	if (typeof v !== 'number') return String(v);
	const text = readingText(v, s.unit);
	// A percentage reads "30 %" here, as it always has.
	return s.unit === '%' ? text.replace(/%$/, ' %') : text;
}

/** Whether two scenes' states differ. */
export const differ = (a: Record<string, unknown>, b: Record<string, unknown>) =>
	JSON.stringify(a) !== JSON.stringify(b);

// ---- entries that are steps ----

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/**
 * An entry homeCore sends as commands, one after another, rather than as
 * one state: `{ actions: [cmd, cmd, …] }` (handlers.rs activate_scene).
 */
export const isSteps = (st: Record<string, unknown>) => Array.isArray(st.actions);
export const stepsOf = (st: Record<string, unknown>): Json[] =>
	Array.isArray(st.actions) ? (st.actions as Json[]) : [];

/**
 * An entry as steps: each thing it set becomes a step of its own, so each
 * reads as one command — power first, as the device would want it.
 */
export function asSteps(st: Record<string, unknown>): { actions: Json[] } {
	if (isSteps(st)) return { actions: stepsOf(st) };
	const keys = Object.keys(st).sort((a, b) => Number(b === 'on') - Number(a === 'on'));
	return { actions: keys.map((k) => ({ [k]: st[k] })) };
}

/**
 * Steps back to one state: kept when it's a single plain state; otherwise
 * how the device is now.
 */
export function asSettings(st: Record<string, unknown>, d: CoreDevice): Record<string, unknown> {
	const steps = stepsOf(st);
	const only = steps.length === 1 ? steps[0] : undefined;
	const settings = settingsOf(d, Infinity);
	if (
		only &&
		typeof only === 'object' &&
		!Array.isArray(only) &&
		Object.keys(only).length > 0 &&
		Object.keys(only).every((k) => settings.some((s) => s.attr === k))
	)
		return { ...only };
	return stateNow(d);
}

/** What an entry sets that the form has no control for — kept, and shown as written. */
export function othersIn(st: Record<string, unknown>, settings: Setting[]): [string, unknown][] {
	if (isSteps(st)) return [];
	return Object.entries(st).filter(([k]) => !settings.some((s) => s.attr === k));
}

/** The settings shown for an entry: the first few, and any it already sets. */
export const shownSettings = (all: Setting[], st: Record<string, unknown>, more: boolean) =>
	more ? all : all.filter((s, i) => i < FIRST || st[s.attr] !== undefined);

/**
 * The first step that can't be sent as it is, in words — "Bathroom, step 1:
 * choose its Favourite" — or null. A speaker joins a scene as "play a
 * favourite" with the favorite still to choose, and a scene saved like that
 * sent a command its plugin had to refuse.
 */
export function unfinished(
	states: Record<string, Record<string, unknown>>,
	deviceOf: (id: string) => CoreDevice | undefined,
	nameOf: (d: CoreDevice) => string
): string | null {
	for (const [id, st] of Object.entries(states)) {
		const d = deviceOf(id);
		const who = d ? nameOf(d) : id;
		// Every setting left: it would send the device nothing.
		if (!isSteps(st)) {
			if (Object.keys(st).length === 0) return `${who}: choose something for it to set`;
			continue;
		}
		const steps = stepsOf(st);
		for (const [i, step] of steps.entries()) {
			const at = `${who}, step ${i + 1}`;
			if (step === undefined || step === null) return `${at}: choose what it does`;
			// `{ action: id, …}`, or the keyed form `{ id: { … } }`.
			const obj = typeof step === 'object' ? (step as Record<string, unknown>) : {};
			const keys = Object.keys(obj);
			const keyed =
				obj.action === undefined && keys.length === 1 && typeof obj[keys[0]!] === 'object';
			const action = keyed ? keys[0] : obj.action;
			const values = (keyed ? obj[keys[0]!] : obj) as Record<string, unknown> | null;
			const spec = d?.schema?.actions?.find((a) => a.id === action);
			// A parameter with a default is filled by it when left empty.
			const missing = spec?.params?.find(
				(p) => p.required && p.default === undefined && (values?.[p.name] ?? '') === ''
			);
			if (missing) return `${at}: choose its ${missing.label ?? words(missing.name)}`;
		}
	}
	return null;
}

/**
 * The name a copy of `name` starts with: "Movie night copy", then
 * "Movie night copy 2" and on while one of `taken` (any case) has it.
 */
export function copyName(name: string, taken: readonly string[]): string {
	const base = `${name.trim() || 'Scene'} copy`;
	const used = new Set(taken.map((t) => t.trim().toLowerCase()));
	if (!used.has(base.toLowerCase())) return base;
	for (let n = 2; ; n++) if (!used.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}
