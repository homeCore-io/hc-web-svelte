/**
 * Plugins (A4): what connects homeCore to devices — each as the house sees
 * it: running or not, how many devices, its version and whether a newer one
 * is in the registry; what it can do (its actions), and an action's progress
 * as it talks back.
 *
 * Shapes follow homeCore's (`GET /plugins`, `/registry/plugins`,
 * `/plugins/{id}/capabilities`, the command stream) — only what the app reads.
 */
import { cap, words, ago } from './card.js';
import { copyOf, knownPluginName, pluginLabel } from './inventory.js';
import type { Field } from './ruleEdit.js';
import { timeOf } from './when.js';
import type { CoreDevice } from './devices.js';

export interface Notice {
	level: 'info' | 'warning' | 'error';
	code: string;
	message: string;
	remedy?: string;
}

export interface HealthProblem {
	code: string;
	state: 'failing' | 'degraded' | 'ok';
	message: string;
	remedy?: string;
	/** `homecore` for what core found; `plugin` repeats one of its notices. */
	source: string;
	/** `knocked_off`: how many times in the last 5 minutes. */
	count?: number;
	since?: string;
}

export interface PluginHealth {
	state: 'failing' | 'degraded' | 'ok';
	problems: HealthProblem[];
	/** What homeCore did about it by itself, in the last 24 hours (core 0.1.133). */
	remediation?: Remediation;
}

/** homeCore restarting a plugin by itself, and whether that helped (core 0.1.133). */
export interface Remediation {
	last_restart_at: string;
	reason: string;
	result: 'restart_failed' | 'checking' | 'knock_offs_stopped' | 'knock_offs_continued' | string;
}

/**
 * Which running copy of a plugin sent its latest heartbeat, and how its
 * connection has gone (core 0.1.133). Every field is the plugin's to send:
 * one on an older SDK sends none.
 */
export interface PluginInstance {
	instance_id?: string;
	pid?: number;
	connects?: number;
	replaced?: number;
	dropped_commands?: number;
	diagnostics?: Record<string, unknown>;
	last_heartbeat_at?: string;
	/** Every copy heard from lately: more than one is two processes under one id. */
	copies?: { instance_id: string; pid?: number; first_seen: string; last_seen: string }[];
	/** Core 0.3.11: the ids of the copies running at the same time (a restart's old copy never is). */
	together?: string[];
}

/**
 * Everything to tell a person about a plugin: its own notices, then what
 * homeCore found that the plugin can't say itself (being knocked off the
 * broker, not running), shown the same way.
 */
export function noticesOf(p: Pick<PluginRecord, 'notices' | 'health'>): Notice[] {
	const found = (p.health?.problems ?? [])
		.filter((x) => x.source === 'homecore')
		.map((x): Notice => ({
			level: x.state === 'failing' ? 'error' : 'warning',
			code: `homecore.${x.code}`,
			message: x.message,
			remedy: x.remedy
		}));
	return [...found, ...(p.notices ?? [])];
}

/**
 * What a finished action handed back, as lines a person reads: each field
 * of an object by its name; a list by how many; nested objects as JSON.
 */
export function resultLines(result: unknown): { label: string; value: string }[] {
	if (result === undefined || result === null) return [];
	if (typeof result !== 'object') return [{ label: 'Result', value: String(result) }];
	if (Array.isArray(result))
		return [{ label: 'Result', value: `${result.length} item${result.length === 1 ? '' : 's'}` }];
	const count = (n: number, what: string) => `${n} ${n === 1 ? what.replace(/s$/, '') : what}`;
	// One thing's parts in a few words: its lists counted, its words kept.
	const brief = (o: Record<string, unknown>): string =>
		Object.entries(o)
			.map(([n, y]) =>
				Array.isArray(y)
					? count(y.length, n.replace(/_/g, ' '))
					: typeof y === 'object' && y !== null
						? ''
						: `${n.replace(/_/g, ' ')} ${String(y)}`
			)
			.filter(Boolean)
			.join(', ');
	const say = (v: unknown): string =>
		v === null || v === undefined
			? '—'
			: typeof v === 'boolean'
				? v
					? 'yes'
					: 'no'
				: Array.isArray(v)
					? v.every((x) => typeof x !== 'object')
						? v.join(', ') || 'none'
						: `${v.length} item${v.length === 1 ? '' : 's'}`
					: typeof v === 'object'
						? Object.entries(v as Record<string, unknown>)
								.map(([k, x]) =>
									typeof x === 'object' && x !== null && !Array.isArray(x)
										? `${k}: ${brief(x as Record<string, unknown>) || '…'}`
										: `${k}: ${say(x)}`
								)
								.join('; ') || '—'
						: String(v);
	return Object.entries(result as Record<string, unknown>).map(([k, v]) => ({
		label: k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
		value: say(v)
	}));
}

export interface PluginAction {
	id: string;
	label: string;
	description?: string;
	params?: Record<string, ParamSchema>;
	stream?: boolean;
	cancelable?: boolean;
	concurrency?: 'multi' | 'single';
	item_key?: string;
	requires_role?: 'admin' | 'user' | 'read_only' | 'signed_in';
	timeout_ms?: number;
	/** It can't be taken back or interrupts the house; ask first (core 0.1.84). */
	danger?: boolean;
}

export interface ParamSchema {
	type?: string;
	title?: string;
	description?: string;
	default?: unknown;
	minimum?: number;
	maximum?: number;
	enum?: unknown[];
	/** Labels for `enum` values — Hue's bridges by name and address. */
	'x-options'?: { value: unknown; label: string }[];
	format?: string;
	writeOnly?: boolean;
}

export interface PluginRecord {
	plugin_id: string;
	status: 'active' | 'offline' | 'stopped' | 'starting' | string;
	enabled: boolean;
	managed: boolean;
	config_path?: string;
	last_heartbeat?: string;
	last_restart?: string;
	restart_count: number;
	uptime_started?: string;
	device_count: number;
	log_level?: string;
	version?: string;
	installed_version?: string;
	supports_management: boolean;
	notices?: Notice[];
	/** Whether it can do its job, as homeCore works it out (core 0.1.132+). */
	health?: PluginHealth;
	/** Its running copy, as its heartbeat says (core 0.1.133). */
	instance?: PluginInstance;
	capabilities?: { actions?: PluginAction[] };
	config_descriptor?: unknown;
	/**
	 * Who published what runs under this id (core 0.2.2, `GET /plugins` only):
	 * the registry key that signed it (`prod-1`), `local` for an uploaded
	 * package, `runtime`, `runtime-host`, `declared`; empty when installed
	 * before publishers were kept.
	 */
	publisher?: string;
	/** The source it was installed from, when not homeCore's own (core 0.3.26). */
	source?: string | null;
	/** Whether homeCore keeps it to its own folder when it runs (core 0.3.26). */
	contained?: boolean;
	/** What its package asks for beyond its own folder (core 0.3.26). */
	asks?: { listen?: number[]; devices?: string[] } | null;
	/** Who turned its containment off (`user:alex`) and when, while it is off (core 0.3.26). */
	uncontained_by?: string;
	uncontained_at?: string;
	/** What is in force for the run that last started; null when not contained or not started. */
	containment?: { files?: boolean; listening?: boolean } | null;
	/**
	 * The plugin runtime it runs on, when it is not homeCore itself (core
	 * 0.3.26). With it, `contained` and `containment` are that runtime's.
	 */
	runtime?: { id: string; name: string; kind: string } | null;
	/** The same as a person reads it: "homeCore (registry key `prod-1`)". */
	publisher_label?: string;
	/**
	 * The package it runs (core 0.3.2): its own id, or for a copy the
	 * package it is a copy of (`plugin.zwave` for `plugin.zwave-2`).
	 */
	package?: string;
	/** The name the operator gave it ("Z-Wave upstairs"), if any (core 0.3.2). */
	display_name?: string | null;
	/** The name its package had when installed (core 0.3.26): for one no Catalog lists. */
	package_name?: string | null;
	/** Its package carried an icon, at `/plugins/{id}/icon` (core 0.3.25). */
	has_icon?: boolean;
	/** And one for dark themes (core 0.3.25). */
	has_icon_dark?: boolean;
}

export interface RegistryPlugin {
	id: string;
	name: string;
	description: string;
	category?: string;
	/** It runs once per homeCore: no "Add another" (core 0.3.2). */
	single_instance?: boolean;
	/** Where the Catalog found it (core 0.3.26). Absent: homeCore's own registry. */
	source?: { id: string; name: string; kind: string };
	/** False for a plugin from another source: homeCore has not looked at it. */
	reviewed?: boolean;
	/** What an install from a source is pinned to: `community:dana/hc-shelly`. */
	publisher?: string;
	/** Who made it, as the source names them. */
	author?: string;
	repo?: string;
	/** `open` or `closed`: whether its code can be read. */
	source_code?: string;
	license?: string;
	contact?: string;
	/** What the newest version asks for beyond its own folder. */
	asks?: { devices?: string[]; listen?: number[] };
	/**
	 * Where the newest version of a source's plugin can run (core 0.3.26):
	 * homeCore itself, or plugin runtimes of these kinds.
	 */
	runs?: {
		native: boolean;
		runtimes: { kind: string; series: string; platform: string; arch: string }[];
	};
	/** The source took the whole plugin back. */
	withdrawn?: { reason?: string; date?: string } | null;
	/** Versions the source took back, by version. */
	withdrawn_versions?: Record<string, { reason?: string; date?: string }>;
	/** The registry has its icon, at `/plugins/catalog/{id}/icon` (core 0.3.25). */
	has_icon?: boolean;
	/** And one for dark themes (core 0.3.25). */
	has_icon_dark?: boolean;
	/** The index's own entries for them; the hash changes with the picture. */
	icon?: { sha256?: string };
	icon_dark?: { sha256?: string };
	versions: {
		version: string;
		min_core?: string;
		asks?: { devices?: string[]; listen?: number[] };
		artifacts: { os: string; arch: string; size: number; runtime?: string; abi?: string }[];
	}[];
}

// ---- versions ----

/** Compare dotted versions by number: 0.1.10 is after 0.1.9. */
export function compareVersions(a: string, b: string): number {
	const pa = a.replace(/^v/, '').split(/[.-]/);
	const pb = b.replace(/^v/, '').split(/[.-]/);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const x = pa[i] ?? '0';
		const y = pb[i] ?? '0';
		const nx = Number(x);
		const ny = Number(y);
		const c = Number.isNaN(nx) || Number.isNaN(ny) ? x.localeCompare(y) : nx - ny;
		if (c !== 0) return c;
	}
	return 0;
}

/**
 * Whether `version` is `min` or newer: `null` while it isn't known yet, so a
 * page can wait instead of saying its homeCore is too old.
 */
export function versionAtLeast(version: string | null, min: string): boolean | null {
	return version === null ? null : compareVersions(version, min) >= 0;
}

type Version = RegistryPlugin['versions'][number];

/**
 * What a version needs that this homeCore isn't: the `min_core` it names,
 * when `core` is older. Undefined when it runs, or when either isn't known.
 */
export const needsCore = (v: Version | undefined, core: string | null | undefined) =>
	v?.min_core && core && compareVersions(core, v.min_core) < 0 ? v.min_core : undefined;

/** The newest version — the newest that runs on `core`, when it's known. */
export const latestOf = (r: RegistryPlugin | undefined, core?: string | null) =>
	r?.versions
		.filter((v) => needsCore(v, core) === undefined)
		.map((v) => v.version)
		.sort(compareVersions)
		.at(-1);

/** The version it runs: what it says, else what was installed. */
export const versionOf = (p: PluginRecord) => p.version ?? p.installed_version;

/** A description's first sentence without its period, to lead a line of facts. */
export function firstSentence(text: string | null | undefined): string | null {
	const t = text?.trim();
	if (!t) return null;
	return (/^.*?[.!?](?=\s|$)/.exec(t)?.[0] ?? t).replace(/[.!?]$/, '');
}

/** The package a plugin runs: its own id, or for a copy the package's. */
export const packageOf = (p: PluginRecord): string => p.package || p.plugin_id;

/** The registry entry for what a plugin runs, matched on its package. */
export const registryOf = (
	p: PluginRecord,
	registry: RegistryPlugin[] = []
): RegistryPlugin | undefined =>
	registry.find((r) => r.id === packageOf(p) && (p.source ?? null) === sourceIdOf(r));

/** The source a Catalog entry is from; null for homeCore's own registry. */
const sourceIdOf = (r: RegistryPlugin) =>
	r.source && r.source.kind !== 'official' && r.source.id !== 'homecore' ? r.source.id : null;

/**
 * A newer version in the registry that runs on `core`, if there is one. Not
 * for an uploaded package: the registry's is another publisher's, and
 * installing it over this one is refused.
 */
export function updateOf(
	p: PluginRecord,
	r: RegistryPlugin | undefined,
	core?: string | null
): string | undefined {
	if (p.publisher === 'local') return undefined;
	const have = versionOf(p);
	const latest = latestOf(r, core);
	return have && latest && compareVersions(latest, have) > 0 ? latest : undefined;
}

// ---- how it is ----

export type Tone = 'good' | 'quiet' | 'bad';

/** Running as the Plugins list says it: turned on and active. */
export const isRunning = (p: PluginRecord) => p.enabled && p.status === 'active';

/**
 * What its runtime says of a placed plugin that exits as often as it is
 * started, with its last output: the `crash_loop` notice (core 0.3.26).
 */
export const keepsExiting = (p: Pick<PluginRecord, 'notices'>) =>
	(p.notices ?? []).find((n) => n.code === 'crash_loop');

/** Its state in words: "Running since 15:07", "Offline — last heard 3 h ago". */
export function stateOf(
	p: PluginRecord,
	now = Date.now()
): { word: string; detail: string; tone: Tone } {
	// Turned off, but homeCore hasn't stopped it yet: it says so, rather than seeming stopped.
	if (!p.enabled) {
		const still =
			p.status === 'active' || p.status === 'not_responding'
				? 'but still running'
				: p.status === 'starting'
					? 'but still starting'
					: '';
		return { word: 'Turned off', detail: still, tone: 'quiet' };
	}
	const since = (iso?: string) => {
		if (!iso) return '';
		const at = new Date(iso);
		const ms = now - at.getTime();
		return ms < 86_400_000 ? `since ${timeOf(at)}` : `for ${ago(ms)}`;
	};
	// On a plugin runtime, which says it exits as often as it is started
	// (core 0.3.26 says so on the plugin too).
	if (keepsExiting(p))
		return { word: 'Keeps exiting', detail: 'each time its runtime starts it', tone: 'bad' };
	switch (p.status) {
		case 'active':
			return { word: 'Running', detail: since(p.uptime_started), tone: 'good' };
		case 'starting':
			// Placed on a runtime and not heard from yet: the runtime starts it.
			return p.runtime?.name
				? { word: 'Not started yet', detail: `waiting for ${p.runtime.name}`, tone: 'quiet' }
				: { word: 'Starting', detail: '', tone: 'quiet' };
		case 'stopped':
			return { word: 'Stopped', detail: '', tone: 'quiet' };
		case 'offline':
			return {
				word: 'Not answering',
				detail: p.last_heartbeat ? `last heard ${ago(now - Date.parse(p.last_heartbeat))} ago` : '',
				tone: 'bad'
			};
		// Running, but never heard from (or no longer): homeCore restarts it (0.1.101).
		case 'not_responding':
			return { word: 'Not responding', detail: 'restarting it', tone: 'bad' };
		default:
			return { word: cap(words(p.status)), detail: '', tone: 'quiet' };
	}
}

export interface Row {
	id: string;
	name: string;
	what: string;
	version?: string;
	update?: string;
	devices: number;
	state: ReturnType<typeof stateOf>;
	/** Its worst notice, for the list. */
	notice?: Notice;
	record: PluginRecord;
}

/**
 * The version a runtime is still installing for a plugin: the one it was
 * placed at, while the plugin itself reports another. A runtime picks up a
 * new version the next time it checks in, so for a minute or so they differ.
 */
export const incomingVersion = (
	placed: { plugin_id: string; version: string }[],
	p: PluginRecord
): string | undefined => {
	const v = placed.find((x) => x.plugin_id === p.plugin_id)?.version;
	return v && v !== versionOf(p) ? v : undefined;
};

/** How many devices homeCore holds for each plugin: the count its own page shows. */
export function heldBy(list: Iterable<CoreDevice>): Record<string, number> {
	const n: Record<string, number> = {};
	for (const d of list) if (d.plugin_id) n[d.plugin_id] = (n[d.plugin_id] ?? 0) + 1;
	return n;
}

/**
 * The rows with the devices homeCore holds for each, as its page counts
 * them. A plugin's own count can lag behind: it's used until they're in (`held` null).
 */
export const withHeld = (rows: Row[], held: Record<string, number> | null): Row[] =>
	held ? rows.map((r) => ({ ...r, devices: held[r.id] ?? 0 })) : rows;

const NOTICE_RANK = { error: 0, warning: 1, info: 2 } as const;

/**
 * The name a plugin is shown by: what the operator called it, else the
 * house's spelling, the registry's name, or one made from its id. A copy
 * with no name of its own is the package's name and its number ("Z-Wave 2").
 */
export function nameOf(p: PluginRecord, r?: RegistryPlugin): string {
	if (p.display_name) return p.display_name;
	const known = knownPluginName(p.plugin_id);
	if (known) return known;
	const copy = packageOf(p) !== p.plugin_id ? copyOf(p.plugin_id) : undefined;
	const base = knownPluginName(packageOf(p)) ?? r?.name ?? (p.package_name || undefined);
	if (copy && base) return `${base} ${copy[1]}`;
	return base ?? pluginLabel(p.plugin_id);
}

/**
 * Whether a plugin id is a runtime's own (`plugin.node-rt35154d31`): a
 * runtime signs in to homeCore as a plugin does, but it is no plugin. It has
 * its card on the Runtimes page.
 */
export const isRuntimeHost = (id: string): boolean =>
	/^plugin\.[a-z0-9-]+-rt[0-9a-z]{6,}$/.test(id);

export function rowsOf(
	list: PluginRecord[],
	registry: RegistryPlugin[] = [],
	now = Date.now(),
	core?: string | null
): Row[] {
	return list
		.filter((p) => !isRuntimeHost(p.plugin_id))
		.map((p) => {
			const r = registryOf(p, registry);
			const notices = [...noticesOf(p)].sort((a, b) => NOTICE_RANK[a.level] - NOTICE_RANK[b.level]);
			return {
				id: p.plugin_id,
				name: nameOf(p, r),
				what: r?.description ?? '',
				version: versionOf(p),
				update: updateOf(p, r, core),
				devices: p.device_count,
				state: stateOf(p, now),
				notice: notices.find((n) => n.level !== 'info'),
				record: p
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** The registry's plugins under the house's own spelling: "WLED", not "Wled". */
export const named = (registry: RegistryPlugin[]): RegistryPlugin[] =>
	registry.map((r) => ({ ...r, name: knownPluginName(r.id) ?? r.name }));

/** "4.0 MB" for this machine's artifact, if the registry says. */
export function sizeOf(
	r: RegistryPlugin,
	version: string,
	platform?: Platform | null
): string | undefined {
	const all = r.versions.find((v) => v.version === version)?.artifacts ?? [];
	// The package this homeCore would install (core 0.3.26 says what it runs
	// on); before that, the first Linux one.
	const a =
		(platform && all.find((x) => x.os === platform.os && x.arch === platform.arch)) ||
		all.find((x) => x.os === (platform?.os ?? 'linux'));
	if (!a) return undefined;
	return a.size < 104_858
		? `${Math.max(1, Math.round(a.size / 1024))} KB`
		: `${(a.size / 1_048_576).toFixed(1)} MB`;
}

/** What homeCore runs on, as the Catalog says it (core 0.3.26). */
export interface Platform {
	os: string;
	arch: string;
}

// ---- actions ----

/** An action's parameters as form fields (the rule editor's, reused). */
export function paramFields(a: PluginAction): Field[] {
	return Object.entries(a.params ?? {}).map(([name, p]): Field => {
		const label = p.title ?? cap(words(name));
		// What the plugin says about it, under it — unless it only repeats the label.
		const help =
			p.description && p.description.toLowerCase() !== label.toLowerCase()
				? p.description
				: undefined;
		if (p.enum?.length) {
			const named = new Map((p['x-options'] ?? []).map((o) => [String(o.value), o.label]));
			return {
				kind: 'choice',
				name,
				label,
				help,
				options: p.enum.map((v) => ({
					value: String(v),
					label: named.get(String(v)) ?? words(String(v))
				})),
				numeric: p.type === 'integer' || p.type === 'number'
			};
		}
		if (p.type === 'integer' || p.type === 'number')
			return { kind: 'number', name, label, help, min: p.minimum, max: p.maximum };
		if (p.type === 'boolean') return { kind: 'bool', name, label, help };
		if (p.type === 'object' || p.type === 'array')
			return { kind: 'json', name, label, help, optional: true };
		const secret =
			p.format === 'password' || p.writeOnly === true || /password|secret|token/i.test(name);
		return { kind: 'text', name, label, help, optional: true, secret };
	});
}

/** The values an action starts with: its defaults. */
export const paramDefaults = (a: PluginAction): Record<string, unknown> =>
	Object.fromEntries(
		Object.entries(a.params ?? {})
			.filter(([, p]) => p.default !== undefined)
			.map(([name, p]) => [name, p.enum ? String(p.default) : p.default])
	);

/** The verb on an action's button. */
export function buttonOf(a: PluginAction): string {
	if (/^(remove|delete|forget|unpair|reset)/i.test(a.id)) return 'Remove';
	if (a.danger) return a.stream || Object.keys(a.params ?? {}).length ? 'Start' : 'Run';
	if (Object.keys(a.params ?? {}).length || a.stream) return a.stream ? 'Start' : 'Run';
	return 'Run';
}

/** The plugin says so; or, from a plugin that doesn't say, its name does. */
export const dangerous = (a: PluginAction) =>
	a.danger === true || /^(remove|delete|forget|unpair|reset|factory|reboot)/i.test(a.id);

// ---- an action talking back ----

export type StreamEvent =
	| { stage: 'progress'; percent?: number; label?: string; message?: string; ts?: string }
	| { stage: 'item'; op: 'add' | 'update' | 'remove'; data: Record<string, unknown>; ts?: string }
	| { stage: 'warning'; message: string; ts?: string }
	| {
			stage: 'awaiting_user';
			prompt: string;
			/** JSON-schema style (`properties`, `required`), or the fields themselves. */
			response_schema?: Record<string, unknown>;
			ts?: string;
	  }
	| { stage: 'complete'; data?: unknown; ts?: string }
	| { stage: 'error'; message: string; data?: { reason?: string }; ts?: string }
	| { stage: 'canceled'; ts?: string }
	| { stage: 'timeout'; message?: string; ts?: string };

export interface Run {
	state: 'running' | 'waiting' | 'done' | 'failed' | 'canceled' | 'timed out';
	percent?: number;
	/** What's happening, newest last. */
	lines: { at: string; text: string; tone: 'plain' | 'warn' | 'bad' | 'good' }[];
	/** Things it found or changed, by key. */
	items: Record<string, Record<string, unknown>>;
	prompt?: { text: string; fields: Field[]; required: string[] };
	result?: unknown;
}

export const startRun = (): Run => ({ state: 'running', lines: [], items: {} });

/** A run after one more event. */
export function runAfter(run: Run, e: StreamEvent, key = 'id'): Run {
	const at = e.ts ? timeOf(e.ts, true) : '';
	// The same words again are the same news: one line, not a hundred.
	const line = (text: string, tone: Run['lines'][number]['tone'] = 'plain') =>
		run.lines.at(-1)?.text === text ? run.lines : [...run.lines, { at, text, tone }];
	switch (e.stage) {
		case 'progress':
			return {
				...run,
				state: 'running',
				prompt: undefined,
				percent: e.percent ?? run.percent,
				lines: e.message || e.label ? line(e.message ?? e.label ?? '') : run.lines
			};
		case 'item': {
			const id = String(e.data?.[key] ?? Object.keys(run.items).length);
			const items = { ...run.items };
			if (e.op === 'remove') delete items[id];
			else items[id] = { ...items[id], ...e.data };
			return {
				...run,
				items,
				lines: e.op === 'add' ? line(`Found ${describe(e.data, key)}.`, 'good') : run.lines
			};
		}
		case 'warning':
			return { ...run, lines: line(e.message, 'warn') };
		case 'awaiting_user': {
			const { props, required } = answerSchema(e.response_schema);
			return {
				...run,
				state: Object.keys(props).length ? 'waiting' : run.state,
				lines: line(e.prompt, 'warn'),
				prompt: Object.keys(props).length
					? { text: e.prompt, fields: paramFields({ id: '', label: '', params: props }), required }
					: undefined
			};
		}
		case 'complete':
			return {
				...run,
				state: 'done',
				percent: 100,
				prompt: undefined,
				result: e.data,
				lines: line('Done.', 'good')
			};
		case 'error':
			return {
				...run,
				state: 'failed',
				prompt: undefined,
				lines: line(
					e.data?.reason === 'plugin_offline' ? 'The plugin stopped answering.' : e.message,
					'bad'
				)
			};
		case 'canceled':
			return { ...run, state: 'canceled', prompt: undefined, lines: line('Canceled.') };
		case 'timeout':
			return {
				...run,
				state: 'timed out',
				prompt: undefined,
				lines: line('It took too long and was stopped.', 'bad')
			};
		default:
			return run;
	}
}

/**
 * What a question asks for: JSON-schema style (`properties`, `required`), or
 * a map of the fields themselves, each saying whether it's `required`.
 */
function answerSchema(schema: Record<string, unknown> | undefined): {
	props: Record<string, ParamSchema>;
	required: string[];
} {
	if (!schema) return { props: {}, required: [] };
	if (schema.properties && typeof schema.properties === 'object')
		return {
			props: schema.properties as Record<string, ParamSchema>,
			required: Array.isArray(schema.required) ? (schema.required as string[]) : []
		};
	const props = Object.fromEntries(
		Object.entries(schema).filter(([, v]) => v !== null && typeof v === 'object')
	) as Record<string, ParamSchema & { required?: boolean }>;
	return {
		props,
		required: Object.entries(props)
			.filter(([, v]) => v.required === true)
			.map(([k]) => k)
	};
}

export const finished = (r: Run) => r.state !== 'running' && r.state !== 'waiting';

function describe(data: Record<string, unknown>, key: string): string {
	const name = data.name ?? data.label ?? data.title;
	return typeof name === 'string' ? name : `${data[key] ?? 'something'}`;
}

// ---- logs ----

export interface LogLine {
	timestamp: string;
	level: string;
	target?: string;
	message: string;
	plugin_id?: string;
	fields?: Record<string, unknown>;
}

export const LEVELS = ['error', 'warn', 'info', 'debug', 'trace'] as const;

/**
 * Whether a plugin started again between two readings of `uptime_started`.
 * homeCore works it out from each heartbeat (its time less whole seconds of
 * uptime), so it wanders by a second or so with nothing restarting.
 */
export function startedAgain(before: string | undefined, now: string | undefined): boolean {
	if (before === now) return false;
	if (!before || !now) return true;
	return Math.abs(Date.parse(now) - Date.parse(before)) > 5000;
}
