/**
 * Plugins' calls to homeCore (A4): list, start and stop, settings, actions
 * and their streams, logs, install and uninstall, runtimes.
 */
import type { InstallProgress } from '#lib/installProgress.js';
import type { Descriptor } from './descriptor.js';
import type { LogLine, PluginRecord, RegistryPlugin, StreamEvent } from './plugins.js';

export type Answer<T> =
	{ ok: true; data: T } | { ok: false; error: string; status?: number; body?: unknown };

export async function call<T>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
	let res: Response;
	try {
		res = await fetch(`/api/v1${path}`, {
			method,
			headers: body === undefined ? undefined : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch {
		return { ok: false, error: 'homeCore is not answering.' };
	}
	const text = await res.text();
	let data: unknown = text;
	try {
		data = text === '' ? null : JSON.parse(text);
	} catch {
		// homeCore's own words, as text.
	}
	if (res.ok) return { ok: true, data: data as T };
	if (res.status === 401 || res.status === 403)
		return { ok: false, error: "You aren't allowed to do this.", status: res.status };
	const said = data as { error?: unknown } | null;
	return {
		ok: false,
		status: res.status,
		body: data,
		error:
			typeof said?.error === 'string'
				? said.error
				: typeof data === 'string' && data.trim()
					? data.trim()
					: `homeCore said no (${res.status}).`
	};
}

const one = (id: string) => `/plugins/${encodeURIComponent(id)}`;

export const loadPlugins = () => call<PluginRecord[]>('GET', '/plugins');
export const loadStatus = () => call<PluginRecord[]>('GET', '/plugins/status');
export const loadPlugin = (id: string) => call<PluginRecord>('GET', one(id));
export const loadRegistry = () =>
	call<{
		plugins: RegistryPlugin[];
		/** The sources the Catalog reads, and what they offer that is not shown (core 0.3.26). */
		sources?: import('./sources.js').CatalogSource[];
		hidden?: import('./sources.js').Hidden[];
		/** What homeCore runs on: which of a version's packages it installs (core 0.3.26). */
		platform?: import('./plugins.js').Platform;
	}>('GET', '/registry/plugins');

export const lifecycle = (id: string, what: 'start' | 'stop' | 'restart') =>
	call<{ ok: boolean }>('POST', `${one(id)}/${what}`);

/** Turn it on or off for good (homeCore keeps it across restarts). */
export const setEnabled = (id: string, enabled: boolean) =>
	call<PluginRecord>('PATCH', one(id), { enabled });

/** How much it logs — until it restarts; homeCore doesn't keep it. */
export const setLogLevel = (id: string, log_level: string) =>
	call<PluginRecord>('PATCH', one(id), { log_level });

/**
 * The name it is shown by ("Z-Wave upstairs"), for telling copies of a plugin
 * apart; empty goes back to its own (core 0.3.2).
 */
export const setName = (id: string, name: string) =>
	call<{ plugin_id: string; display_name: string | null }>('PATCH', one(id), { name });

export interface Uninstalled {
	devices_removed: number;
	affected_rules: string[];
	config_removed: boolean;
}
export const uninstall = (id: string, keepConfig: boolean) =>
	call<Uninstalled>('DELETE', `${one(id)}?keep_config=${keepConfig}`);

export const removeDevices = (id: string) =>
	call<{ deleted: number; affected_rules: string[] }>('DELETE', `${one(id)}/devices`);

export interface Installed {
	installed: string;
	version: string;
	reinstall: boolean;
	activated: boolean;
	note?: string;
	/** Something the install left wrong, such as an MQTT profile now in this plugin's instance. */
	warning?: string | null;
	/** Whether it runs kept to its own folder (core 0.3.26). */
	contained?: boolean;
	/** What its package asks for beyond its folder (core 0.3.26). */
	asks?: { listen?: number[]; devices?: string[] };
}
/** Sent to a plugin runtime instead (202): it installs it on its next check-in. */
export interface Placed {
	placed_on: string;
	plugin_id: string;
	version: string;
	note?: string;
	warning?: string | null;
}
/** Which copy of a package an install is for (core 0.3.2). */
export type Copy =
	/** Update this installed plugin (`plugin.zwave-2`). */
	| { instance: string }
	/** Add another copy under the next free id. */
	| { newInstance: true };
/**
 * Install or update from the registry. `id` is the package. With
 * `replacePublisher` it installs over a plugin from another publisher on
 * purpose (see `publisherConflict`). An update names the plugin it updates
 * (`copy`), so a package from someone else is refused, never added beside it.
 */
export const install = (
	id: string,
	version?: string,
	runtimeId?: string,
	replacePublisher = false,
	copy?: Copy,
	/** From another source (core 0.3.26): its id, and that the person agreed to the risk shown. */
	from?: { source: string; acceptRisk: boolean }
) =>
	call<Installed | Placed>('POST', '/plugins/install', {
		id,
		...(from ? { source: from.source, accept_risk: from.acceptRisk } : {}),
		...(version ? { version } : {}),
		...(runtimeId ? { runtime_id: runtimeId } : {}),
		...(replacePublisher ? { replace_publisher: true } : {}),
		...(copy && 'instance' in copy ? { instance: copy.instance } : {}),
		...(copy && 'newInstance' in copy ? { new_instance: true } : {})
	});
export const wasPlaced = (r: Installed | Placed): r is Placed => 'placed_on' in r;
/**
 * homeCore's 409 when more than one runtime could run it: the runtimes to
 * choose from, or nothing when the refusal was something else.
 */
export function runtimesToChoose(r: Answer<unknown>): string[] {
	if (r.ok || r.status !== 409) return [];
	const ids = (r.body as { runtimes?: unknown } | null)?.runtimes;
	return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
}

// ---- publishers ----

/**
 * Who published a plugin, as a person reads it — homeCore's own words for
 * each (`describe_publisher`): a registry key is homeCore's, `local` an
 * uploaded package, `declared` one written into homecore.toml by hand.
 */
export function publisherText(p: string | undefined): string {
	switch (p ?? '') {
		case '':
			return 'not recorded (installed before homeCore kept publishers)';
		case 'local':
			return 'an uploaded package';
		case 'declared':
			return 'homecore.toml (by hand)';
		case 'runtime':
			return 'homeCore, on a plugin runtime';
		case 'runtime-host':
			return 'homeCore (a plugin runtime)';
		default:
			return `homeCore (registry key ${p})`;
	}
}

/** A plugin's publisher in words: homeCore's label when it sent one, else ours. */
export const publisherOf = (p: { publisher?: string; publisher_label?: string }) =>
	p.publisher_label?.replace(/`/g, '') || publisherText(p.publisher);

/** An install refused because the package is from another publisher than what's installed. */
export interface PublisherConflict {
	pluginId: string;
	/** Raw, as homeCore keeps them: `prod-1`, `local`, `declared`… */
	installed: string;
	offered: string;
}

/**
 * homeCore's other 409 (core 0.2.2): the package comes from another
 * publisher than the installed plugin, and would take over its login and
 * devices. Null for any other answer, the runtime choice included.
 */
export function publisherConflict(r: Answer<unknown>, id = ''): PublisherConflict | null {
	if (r.ok || r.status !== 409) return null;
	const b = r.body as {
		plugin_id?: unknown;
		installed_publisher?: unknown;
		offered_publisher?: unknown;
	} | null;
	if (typeof b?.installed_publisher !== 'string' || typeof b.offered_publisher !== 'string')
		return null;
	return {
		pluginId: typeof b.plugin_id === 'string' ? b.plugin_id : id,
		installed: b.installed_publisher,
		offered: b.offered_publisher
	};
}

/** The refusal in a sentence, both publishers named. */
export const conflictText = (c: PublisherConflict, name: string) =>
	`${name} here is from ${publisherText(c.installed)}; this package is from ${publisherText(c.offered)}. homeCore refused it, since it would take over ${name}’s login and devices.`;

/** The warning before replacing the publisher on purpose. */
export const replaceWarning = (c: PublisherConflict, name: string) =>
	`The package from ${publisherText(c.offered)} takes the place of the one from ${publisherText(c.installed)}. It keeps ${name}’s settings, login and devices, so it can do everything ${name} does now. Only do this for a package you trust, such as your own build or a fork you chose.`;

/** Each plugin's publisher, from `GET /plugins` (the only list that carries it). */
export async function loadPublishers(): Promise<
	Record<string, { publisher?: string; publisher_label?: string }>
> {
	const r = await loadPlugins();
	if (!r.ok) return {};
	return Object.fromEntries(
		r.data
			.filter((p) => p.publisher !== undefined)
			.map((p) => [p.plugin_id, { publisher: p.publisher, publisher_label: p.publisher_label }])
	);
}

// ---- uninstalling: what goes with it ----

/** What uninstalling a plugin would do (`GET /plugins/{id}/removal`). Changes nothing. */
export interface RemovalPreview {
	plugin_id: string;
	devices: { device_id: string; name: string }[];
	automations: { id: string; name: string; enabled: boolean }[];
}
/** The preview, or null on a homeCore without it (or nothing to say). */
export async function previewRemoval(id: string): Promise<RemovalPreview | null> {
	const r = await call<RemovalPreview>('GET', `${one(id)}/removal`);
	if (!r.ok || !r.data || typeof r.data !== 'object') return null;
	return {
		plugin_id: r.data.plugin_id ?? id,
		devices: Array.isArray(r.data.devices) ? r.data.devices : [],
		automations: Array.isArray(r.data.automations) ? r.data.automations : []
	};
}

/** The uninstall dialog's lists: the devices it deletes, the automations it turns off. */
export function removalLists(p: RemovalPreview): { heading: string; items: string[] }[] {
	const out: { heading: string; items: string[] }[] = [];
	const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
	if (p.devices.length)
		out.push({
			heading: `Deletes ${n(p.devices.length, 'device', 'devices')}`,
			items: [...p.devices].map((d) => d.name || d.device_id).sort((a, b) => a.localeCompare(b))
		});
	if (p.automations.length) {
		const on = p.automations.filter((a) => a.enabled).length;
		out.push({
			heading: on
				? `Turns off ${n(on, 'automation', 'automations')} that use${on === 1 ? 's' : ''} them`
				: `${n(p.automations.length, 'automation uses', 'automations use')} them`,
			items: [...p.automations]
				.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name))
				.map((a) => (a.enabled ? a.name || a.id : `${a.name || a.id} (already off)`))
		});
	}
	return out;
}

// ---- settings ----

export interface PluginConfig {
	format: 'toml' | 'remote';
	raw?: string;
	config?: Record<string, unknown>;
	config_error?: string;
}
export const loadConfig = (id: string) => call<PluginConfig>('GET', `${one(id)}/config`);
export const loadDescriptor = (id: string) =>
	call<{ descriptor: Descriptor }>('GET', `${one(id)}/config/descriptor`);

export const loadSchema = (id: string) =>
	call<{ schema: Record<string, unknown> }>('GET', `${one(id)}/config/schema`);

export type ConfigWrite =
	| { patch: Record<string, Record<string, unknown>> }
	| { array_of_tables: { section: string; items: unknown[] } }
	| { raw: string };
export const saveConfig = (id: string, body: ConfigWrite) =>
	call<{ ok: boolean }>('PUT', `${one(id)}/config`, body);

// ---- actions ----

export type Started =
	| { kind: 'stream'; request_id: string }
	| { kind: 'reply'; reply: Record<string, unknown> }
	| { kind: 'busy'; request_id?: string };

/** Run an action: a reply, or a stream to follow. */
export async function runAction(
	id: string,
	action: string,
	params: Record<string, unknown>
): Promise<Answer<Started>> {
	const res = await call<Record<string, unknown>>('POST', `${one(id)}/command`, {
		action,
		...params
	});
	if (!res.ok) {
		if (res.status === 409) {
			const b = res.body as { active_request_id?: string } | undefined;
			return { ok: true, data: { kind: 'busy', request_id: b?.active_request_id } };
		}
		return res;
	}
	const reply = res.data ?? {};
	if (reply.status === 'accepted' && typeof reply.request_id === 'string')
		return { ok: true, data: { kind: 'stream', request_id: reply.request_id } };
	// A reply that says it failed comes back as success; it isn't one.
	if (reply.status === 'error')
		return {
			ok: false,
			error: typeof reply.error === 'string' ? reply.error : 'The plugin said no.'
		};
	return { ok: true, data: { kind: 'reply', reply } };
}

export const cancelAction = (id: string, requestId: string) =>
	call<unknown>('POST', `${one(id)}/command`, { action: 'cancel', target_request_id: requestId });

export const answerAction = (id: string, requestId: string, response: Record<string, unknown>) =>
	call<unknown>('POST', `${one(id)}/command`, {
		action: 'respond',
		target_request_id: requestId,
		response
	});

/** Follow an action's stream; returns the way to stop listening. */
export function follow(
	id: string,
	requestId: string,
	on: (e: StreamEvent) => void,
	onClose: () => void
): () => void {
	const source = new EventSource(
		`/api/v1${one(id)}/command/${encodeURIComponent(requestId)}/stream`
	);
	const seen = new Set<string>();
	source.addEventListener('stream', (m) => {
		let e: StreamEvent;
		try {
			e = JSON.parse((m as MessageEvent).data) as StreamEvent;
		} catch {
			return;
		}
		const key = `${e.stage}:${e.ts ?? ''}`;
		if (seen.has(key)) return;
		seen.add(key);
		on(e);
		if (['complete', 'error', 'canceled', 'timeout'].includes(e.stage)) {
			source.close();
			onClose();
		}
	});
	// homeCore closes the stream after the last event; the browser would
	// reconnect and replay — don't.
	source.onerror = () => {
		if (source.readyState !== EventSource.OPEN) {
			source.close();
			onClose();
		}
	};
	return () => source.close();
}

// ---- logs ----

/** A plugin's newest log lines, oldest first; with `since`, only those after it. */
export const loadLogs = (id: string, level: string, limit = 300, since?: string) =>
	call<{ lines: LogLine[] }>(
		'GET',
		`/logs?plugin_id=${encodeURIComponent(id)}&level=${encodeURIComponent(level)}&limit=${limit}` +
			(since ? `&since=${encodeURIComponent(since)}` : '')
	);

// ---- runtimes ----

/** A runtime as homeCore lists it. Never carries its password. */
export interface Runtime {
	runtime_id: string;
	name: string;
	kind: string;
	abi: string;
	/** Its plugin id in homeCore, and its broker username. */
	plugin_id: string;
	homecore_url: string;
	created_at: string;
	/** Reported when it connects. */
	arch?: string;
	host_version?: string;
	hostname?: string;
	network_mode?: string;
	source_ip?: string;
	/** Its own page: the port inside its container, and an address the operator set. Host 0.2.1+. */
	page_port?: number;
	page_url?: string;
	last_seen_at?: string;
	/** The most plugins it may hold; absent means no limit. */
	max_plugins?: number;
	/** Older than this homeCore expects: pull the newer image and restart it. */
	outdated?: boolean;
	/** The oldest runtime host this homeCore works with. */
	min_host_version?: string;
}
/** What is inside a connection key. */
export interface RuntimeKeyDetails {
	url: string;
	broker_host: string;
	broker_port: number;
	runtime_id: string;
	username: string;
	secret: string;
	kind: string;
	abi: string;
}
/** Returned once, when a runtime is added or its login reset. */
export interface IssuedKey {
	runtime: Runtime;
	key: string;
	details: RuntimeKeyDetails;
}
export interface BrokerStatus {
	host: string;
	port: number;
	reachable_from_network: boolean;
	can_open: boolean;
}
export const loadRuntimes = () => call<{ runtimes: Runtime[] }>('GET', '/plugin-runtimes');
/**
 * The languages a runtime can be added for: what the registry publishes for,
 * plus kinds already added. A homeCore from before runtimes for any language
 * (0.1.124) hosts only Python.
 */
export async function loadKinds(): Promise<Answer<string[]>> {
	const r = await call<{ kinds: string[] }>('GET', '/plugin-runtimes/kinds');
	if (r.ok) return { ok: true, data: r.data.kinds ?? [] };
	return r.status === 404 || r.status === 405 ? { ok: true, data: ['python'] } : r;
}
export const addRuntime = (body: {
	name: string;
	kind: string;
	homecore_url: string;
	max_plugins?: number;
}) => call<IssuedKey>('POST', '/plugin-runtimes', body);
export const updateRuntime = (id: string, body: { name?: string; max_plugins?: number | null }) =>
	call<Runtime>('PATCH', `/plugin-runtimes/${encodeURIComponent(id)}`, body);
export const resetRuntime = (id: string) =>
	call<IssuedKey>('POST', `/plugin-runtimes/${encodeURIComponent(id)}/reset`);
export const removeRuntime = (id: string) =>
	call<{ removed: string; plugins_removed: string[] }>(
		'DELETE',
		`/plugin-runtimes/${encodeURIComponent(id)}`
	);
export const loadBroker = () => call<BrokerStatus>('GET', '/plugin-runtimes/broker');
export const openBroker = () =>
	call<{ restart_required: boolean }>('POST', '/plugin-runtimes/broker/open');
/** Which plugins run on which runtime. homeCore without runtimes answers 404: none. */
export interface Placement {
	runtime_id: string;
	plugin_id: string;
	version: string;
	placed_at: string;
	/** The Python it runs on, as `python 3.13.18`. Absent before core 0.1.119. */
	interpreter?: string | null;
	/** The engines it runs beside itself, as `zigbee2mqtt 2.14.4` (core 0.3.20). */
	engines?: string[];
	/** Where its runtime is with installing it (core 0.3.23); absent once it runs. */
	progress?: InstallProgress | null;
}
export async function loadPlacements(): Promise<Answer<Placement[]>> {
	const r = await call<{ placements: Placement[] }>('GET', '/plugin-runtimes/placements');
	if (r.ok) return { ok: true, data: r.data.placements ?? [] };
	return r.status === 404 ? { ok: true, data: [] } : r;
}
export const runtimeName = (r: Runtime | undefined, id: string) => r?.name ?? id;

/** One Python series in use on one runtime, and whether a newer patch waits. */
export interface InterpreterUse {
	runtime_id: string;
	kind: string;
	/** e.g. `cp313`. */
	series: string;
	/** The versions its plugins run on now; normally one. */
	versions: string[];
	/** The newest the registry lists, when it is newer than one in use. */
	update?: string | null;
	/** It gets no more fixes upstream. */
	eol: boolean;
	/** The plugins that run on it, and restart when it is updated. */
	plugins: string[];
}
/** homeCore before interpreters, or without runtimes or a registry: none. */
export async function loadInterpreters(): Promise<Answer<InterpreterUse[]>> {
	const r = await call<{ interpreters: InterpreterUse[] }>('GET', '/plugin-runtimes/interpreters');
	if (r.ok) return { ok: true, data: r.data.interpreters ?? [] };
	return r.status === 404 || r.status === 405 || r.status === 503 ? { ok: true, data: [] } : r;
}
/** Move every plugin on this runtime that runs on `series` to its newest patch. */
export const updateInterpreter = (runtimeId: string, kind: string, series: string) =>
	call<{ version: string; plugins: { plugin_id: string; from: string }[] }>(
		'POST',
		`/plugin-runtimes/${encodeURIComponent(runtimeId)}/interpreters/update`,
		{ kind, series }
	);

/**
 * A program a plugin runs beside itself (Zigbee2MQTT for the Zigbee plugin),
 * delivered by homeCore: the version it has, and a newer one when one waits.
 */
export interface EngineUse {
	runtime_id: string;
	plugin_id: string;
	kind: string;
	/** The major line the plugin was built for, e.g. `2`. */
	series: string;
	version: string;
	/** The newest the registry lists in the series, when newer than `version`. */
	update?: string | null;
	available: string[];
}
/** homeCore before engines (0.3.20), or without runtimes or a registry: none. */
export async function loadEngines(): Promise<Answer<EngineUse[]>> {
	const r = await call<{ engines: EngineUse[] }>('GET', '/plugin-runtimes/engines');
	if (r.ok) return { ok: true, data: r.data.engines ?? [] };
	return r.status === 404 || r.status === 405 || r.status === 503 ? { ok: true, data: [] } : r;
}
/** Move one plugin's engine to the newest version of its series; the plugin restarts. */
export const updateEngine = (runtimeId: string, pluginId: string, kind: string) =>
	call<{ version: string }>(
		'POST',
		`/plugin-runtimes/${encodeURIComponent(runtimeId)}/engines/update`,
		{ plugin_id: pluginId, kind }
	);

/** One plugin to bring up to a newer version. */
export interface Pending {
	id: string;
	/** The package it runs: its own id, or a copy's package. */
	package?: string;
	name: string;
	version: string;
}
/** How one update went: the answer from homeCore, or why it didn't. */
export interface Updated {
	plugin: Pending;
	error?: string;
	/** Sent to its runtime, which installs it the next time it checks in. */
	placed?: boolean;
}
/**
 * Every plugin with a newer version, one after another, so the house never
 * restarts them all at once. One that fails doesn't stop the rest. A plugin on
 * a runtime stays on that runtime, as its own Update keeps it.
 */
export async function updateAll(
	list: Pending[],
	step: (at: number, p: Pending) => void = () => {}
): Promise<Updated[]> {
	const placed = await loadPlacements();
	const on = (id: string) =>
		placed.ok ? placed.data.find((x) => x.plugin_id === id)?.runtime_id : undefined;
	const done: Updated[] = [];
	for (const [i, p] of list.entries()) {
		step(i, p);
		const r = await install(p.package ?? p.id, p.version, on(p.id), false, { instance: p.id });
		if (r.ok) {
			done.push({ plugin: p, placed: wasPlaced(r.data) });
			continue;
		}
		// Never replaced in passing: that's a choice made on the plugin's own page.
		const c = publisherConflict(r, p.id);
		done.push({
			plugin: p,
			error: c ? `${conflictText(c, p.name)} Its page offers to replace the publisher.` : r.error
		});
	}
	return done;
}
