/**
 * What's wrong, for someone looking after the house from afar (core
 * 0.1.133): a plugin's running copy and its broker connections, what
 * homeCore did about it by itself, `GET /diagnostics` gathered into one
 * page, and the broker's deny list.
 *
 * Shapes follow homeCore's (`/broker/connections`, `/broker/deny`,
 * `/diagnostics`) — only what the app reads. All of it is new in 0.1.133
 * and optional, so an older homeCore or plugin simply shows less.
 */
import { ago } from './card.js';
import type { LogLine, PluginHealth, PluginInstance, Remediation } from './plugins.js';
import { momentOf, timeOf } from './when.js';

// ---- shapes ----

/** One network connection to the embedded broker. */
export interface BrokerConnection {
	id: number;
	client_id: string | null;
	user: string | null;
	peer: string | null;
	listener: string | null;
	connected_at: string;
	login: 'accepted' | 'refused' | 'denied' | null;
	replaced: boolean;
	knock_offs: number;
	deny_id?: string;
	closed_at?: string;
	reason?: string;
}

/** A client id the broker keeps dropping for another with the same id. */
export interface KnockedOff {
	client_id: string;
	count: number;
	first: string;
	last: string;
}

/** `GET /broker/connections`. */
export interface BrokerConnections {
	live: BrokerConnection[];
	recent: BrokerConnection[];
	knocked_off: KnockedOff[];
	knocked_off_window_secs: number;
	deny_enforced: boolean;
}

/** One entry on the broker's deny list. */
export interface DenyEntry {
	id: string;
	client_id: string | null;
	peer: string | null;
	label: string;
	reason: string | null;
	created_at: string;
	expires_at: string;
	created_by: string | null;
	refused: number;
	last_refused_at: string | null;
}

/** A command that wasn't seen to work. */
export interface DiagCommand {
	device_id: string;
	device_name?: string;
	plugin_id?: string;
	status: 'unconfirmed' | 'failed' | string;
	message?: string;
	code?: string;
	source?: 'rule' | 'api' | string;
	source_id?: string;
	sent_at: string;
}

/** `GET /diagnostics`. */
export interface Diagnostics {
	generated_at: string;
	core: { version: string; started_at: string; uptime_secs: number };
	summary: string[];
	plugins: {
		plugin_id: string;
		name?: string;
		status?: string;
		health?: PluginHealth;
		instance?: PluginInstance;
	}[];
	broker: {
		available: boolean;
		knocked_off: KnockedOff[];
		deny: { enforced: boolean; entries: DenyEntry[] };
	};
	logs: { counts: { warn: number; error: number }; recent: LogLine[] };
	silent_devices: {
		plugin_id: string;
		devices: { device_id: string; name?: string; last_seen?: string | null }[];
	}[];
	commands: { unconfirmed: DiagCommand[]; failed: DiagCommand[] };
	rule_steps: {
		rule_id: string;
		rule_name?: string;
		run_at: string;
		/** The step in words ("step 1", or its description). */
		step: string;
		/** Where it sits in the rule, from 0. */
		step_index: number;
		action_type: string;
		status: string;
		message?: string;
	}[];
	restarts: { plugin_id: string; at: string; reason: string; result: string }[];
}

/** homeCore's own broker client: never refused, so never offered. */
export const CORE_CLIENT = 'internal.core';

// ---- a plugin's connection ----

export interface Fact {
	label: string;
	value: string;
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** A plugin's running copy as facts, only those it sends. */
export function instanceFacts(i: PluginInstance | undefined, now = Date.now()): Fact[] {
	if (!i) return [];
	const out: Fact[] = [];
	if (i.pid !== undefined) out.push({ label: 'Process id', value: String(i.pid) });
	if (i.connects !== undefined) {
		// A plugin's first heartbeat is written before its first connection is
		// acknowledged and says 0, though it arrived over that connection. It is
		// counted here: "0 (never reconnected)" was shown for a connected plugin
		// until its next heartbeat, a minute later.
		const made = Math.max(1, i.connects);
		out.push({
			label: 'Connections made',
			value: made === 1 ? '1 (never reconnected)' : `${made} since it started`
		});
	}
	if (i.replaced !== undefined)
		out.push({
			label: 'Pushed off',
			value: i.replaced ? `${times(i.replaced)}, by another connection under its id` : 'never'
		});
	if (i.dropped_commands !== undefined)
		out.push({
			label: 'Commands dropped',
			value: i.dropped_commands ? String(i.dropped_commands) : 'none'
		});
	if (i.last_heartbeat_at)
		out.push({ label: 'Last heartbeat', value: agoText(i.last_heartbeat_at, now) });
	if (i.instance_id) out.push({ label: 'Copy id', value: i.instance_id });
	return out;
}

/** "12 s ago", "4 min ago". */
function agoText(iso: string, now: number): string {
	const ms = now - Date.parse(iso);
	return ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s ago` : `${ago(ms)} ago`;
}

/**
 * The copies to list: only those running at the same time, and only when
 * there are two or more, which is the trouble. A restart's old copy is still
 * among the copies heard lately, but never ran with the new one. A core
 * before 0.3.11 doesn't say which ran together, so every copy counts there.
 */
export function extraCopies(i: PluginInstance | undefined) {
	const copies = i?.copies ?? [];
	const running = i?.together ? copies.filter((c) => i.together!.includes(c.instance_id)) : copies;
	return running.length > 1 ? running : [];
}

/** What homeCore did by itself, in a sentence or two. */
export function remediationText(r: Remediation, now = Date.now()): string {
	const when = momentOf(r.last_restart_at, now, true);
	const why = r.reason ? ` (${r.reason})` : '';
	switch (r.result) {
		case 'restart_failed':
			return `homeCore tried to restart it ${when}${why}, but the restart didn’t go through. Restart it yourself, or look at its log.`;
		case 'checking':
			return `homeCore restarted it ${when}${why}. It’s too soon to say whether that helped.`;
		case 'knock_offs_stopped':
			return `homeCore restarted it ${when}${why}, and that fixed it: nothing has pushed it off since, so the other connection was an old copy of itself.`;
		case 'knock_offs_continued':
			return `homeCore restarted it ${when}${why}, but something still pushes it off, so the other connection is somewhere else. Diagnostics shows where it comes from and can refuse it.`;
		default:
			return `homeCore restarted it ${when}${why}.`;
	}
}

/** "last_good_refresh" → "Last good refresh". */
const inWords = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** One value in words: no value, yes or no, a time as a moment, a list by commas. */
function sayValue(v: unknown, now: number): string {
	if (v === null || v === undefined || v === '') return 'None';
	if (typeof v === 'boolean') return v ? 'Yes' : 'No';
	if (typeof v === 'string')
		return ISO_TIME.test(v) && Number.isFinite(Date.parse(v)) ? momentOf(v, now) : v;
	if (Array.isArray(v)) return v.length ? v.map((x) => sayValue(x, now)).join(', ') : 'None';
	if (isObject(v)) {
		const parts = Object.entries(v).map(
			([k, x]) => `${inWords(k).toLowerCase()} ${sayValue(x, now)}`
		);
		return parts.length ? parts.join(', ') : 'None';
	}
	return String(v);
}

/** An object's keys as facts, one level of nesting told as "Outer, inner". */
function factsOf(o: Record<string, unknown>, now: number, lead = ''): Fact[] {
	return Object.entries(o).flatMap(([k, v]) => {
		const label = lead ? `${lead}, ${inWords(k).toLowerCase()}` : inWords(k);
		return isObject(v) && !lead && Object.keys(v).length
			? factsOf(v, now, label)
			: [{ label, value: sayValue(v, now) }];
	});
}

/** A plugin's diagnostics as facts: each key in words, nothing as raw JSON. */
export function diagnosticFacts(d: Record<string, unknown> | undefined, now = Date.now()): Fact[] {
	return d ? factsOf(d, now) : [];
}

export interface FactGroup {
	/** Empty for the plain facts at the top. */
	title: string;
	facts: Fact[];
}

/**
 * A plugin's diagnostics in groups: its plain values first, then one group for
 * each thing it tells of by name (a bridge, a hub), headed "Bridges: 001788…"
 * when the key holds several.
 */
export function diagnosticGroups(
	d: Record<string, unknown> | undefined,
	now = Date.now()
): FactGroup[] {
	if (!d) return [];
	const plain: Record<string, unknown> = {};
	const groups: FactGroup[] = [];
	for (const [k, v] of Object.entries(d)) {
		const each = isObject(v) ? Object.entries(v) : [];
		if (each.length && each.every(([, x]) => isObject(x)))
			for (const [name, x] of each)
				groups.push({
					title: `${inWords(k)}: ${name}`,
					facts: factsOf(x as Record<string, unknown>, now)
				});
		else plain[k] = v;
	}
	const top = factsOf(plain, now);
	return top.length ? [{ title: '', facts: top }, ...groups] : groups;
}

/** The address without its port: "10.0.0.5:51234" → "10.0.0.5", "[::1]:80" → "::1". */
export function hostOf(peer: string | null | undefined): string | null {
	if (!peer) return null;
	const v6 = /^\[([^\]]+)\](:\d+)?$/.exec(peer);
	if (v6) return v6[1]!;
	const m = /^([^:]+):\d+$/.exec(peer);
	return m ? m[1]! : peer;
}

/** A client's connections: the live ones, then the recently closed. */
export function connectionsFor(c: BrokerConnections | null, clientId: string) {
	return {
		live: c?.live.filter((x) => x.client_id === clientId) ?? [],
		recent: c?.recent.filter((x) => x.client_id === clientId) ?? [],
		knocked: c?.knocked_off.find((k) => k.client_id === clientId)
	};
}

/** A connection in a line: where from, since when, and its fight. */
export function connectionText(c: BrokerConnection, now = Date.now()): string {
	const parts = [c.peer ? `from ${c.peer}` : 'from an address the broker didn’t log'];
	if (c.closed_at) {
		parts.push(`${momentOf(c.connected_at, now, true)} to ${timeOf(c.closed_at, true)}`);
		if (c.reason) parts.push(c.reason);
	} else parts.push(`connected since ${momentOf(c.connected_at, now, true)}`);
	if (c.user && c.user !== c.client_id) parts.push(`signed in as ${c.user}`);
	if (c.login === 'refused') parts.push('its login was refused');
	if (c.login === 'denied') parts.push('refused by the deny list');
	if (c.knock_offs) parts.push(`its id was pushed off ${times(c.knock_offs)} in 30 min`);
	return parts.join(' · ');
}

/**
 * The addresses seen using a client id lately, each once, newest first: the
 * places a "Refuse" can be aimed at without refusing the plugin itself.
 */
export function peersOf(c: BrokerConnections | null, clientId: string) {
	const seen = new Map<string, { host: string; live: boolean; last: string; pushedOff: boolean }>();
	const all = [...(c?.live ?? []), ...(c?.recent ?? [])].filter((x) => x.client_id === clientId);
	for (const x of all) {
		const host = hostOf(x.peer);
		if (!host) continue;
		const last = x.closed_at ?? x.connected_at;
		const was = seen.get(host);
		seen.set(host, {
			host,
			live: (was?.live ?? false) || !x.closed_at,
			last: was && was.last > last ? was.last : last,
			pushedOff: (was?.pushedOff ?? false) || x.replaced
		});
	}
	return [...seen.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// ---- refusing ----

/** How long a refusal lasts, to choose from. */
export const DENY_DURATIONS = [
	{ secs: 3600, label: '1 hour' },
	{ secs: 6 * 3600, label: '6 hours' },
	{ secs: 24 * 3600, label: '1 day' },
	{ secs: 7 * 24 * 3600, label: '7 days' }
] as const;

export const durationLabel = (secs: number) =>
	DENY_DURATIONS.find((d) => d.secs === secs)?.label ??
	(secs % 3600 === 0 ? `${secs / 3600} hours` : `${Math.round(secs / 60)} minutes`);

export interface DenyTarget {
	client_id?: string;
	peer?: string;
}

/** `POST /broker/deny`'s body for a target. */
export const denyBody = (t: DenyTarget, secs: number, reason?: string) => ({
	...(t.client_id ? { client_id: t.client_id } : {}),
	...(t.peer ? { peer: hostOf(t.peer) } : {}),
	duration_secs: secs,
	...(reason ? { reason } : {})
});

/**
 * The question before refusing: what it refuses, that it takes effect only
 * when that connection next reconnects, and for how long. `mayBePlugin`
 * when the target could be the real plugin — a connection up now, or the
 * only address seen using the id (both copies on one host) — so refusing
 * it may lock the plugin out.
 */
export function denyQuestion(t: DenyTarget, secs: number, mayBePlugin = false) {
	const host = hostOf(t.peer);
	const who =
		t.client_id && host
			? `${t.client_id} from ${host}`
			: t.client_id
				? t.client_id
				: `anything from ${host}`;
	const lost: string[] = [
		`The broker refuses ${who} for ${durationLabel(secs)}, then lets it in again.`,
		'A connection already up stays up until it next reconnects; one pushing a plugin off reconnects within seconds.'
	];
	if (t.client_id && !host)
		lost.push(
			`This refuses every connection under ${t.client_id}, the plugin itself included, wherever it connects from.`
		);
	else if (mayBePlugin)
		lost.push('This may be the plugin itself; it will be refused when it next reconnects.');
	lost.push(
		'The refusal stays in force across a restart of homeCore; lift it sooner with “Let it in”.'
	);
	return {
		title: `Refuse ${who}?`,
		lost,
		go: 'Refuse',
		danger: true
	};
}

/**
 * "Refused 12 times, last at 14:02 · until today, 15:00". Who added it is
 * left out: `created_by` is a user or key id, and the audit log says who.
 */
export function denyText(e: DenyEntry, now = Date.now()): string {
	return [
		e.refused
			? `refused ${times(e.refused)}${e.last_refused_at ? `, last at ${timeOf(e.last_refused_at, true)}` : ''}`
			: 'nothing refused yet',
		`until ${momentOf(e.expires_at, now, true)}`
	].join(' · ');
}

/** A Refuse button's words for a screen reader: what it refuses, where from. */
export function refuseLabel(t: DenyTarget): string {
	const host = hostOf(t.peer);
	return t.client_id && host
		? `Refuse from this address: ${t.client_id} from ${host}`
		: t.client_id
			? `Refuse this id everywhere: ${t.client_id}`
			: `Refuse from this address: anything from ${host}`;
}

/** A rule step with trouble, in a line: "Step 2: Turn on the lamp: no reply". */
export function stepText(s: Diagnostics['rule_steps'][number]): string {
	const what = s.message || (s.status === 'error' ? 'failed' : 'a warning');
	return [`Step ${s.step_index + 1}`, s.step, what].filter(Boolean).join(': ');
}

// ---- the diagnostics page ----

/** Whether there's anything in it worth a look. */
export function anyTrouble(d: Diagnostics): boolean {
	return (
		d.summary.length > 0 ||
		d.plugins.some((p) => p.health && p.health.state !== 'ok') ||
		d.broker.knocked_off.length > 0 ||
		d.silent_devices.some((s) => s.devices.length > 0) ||
		d.commands.unconfirmed.length + d.commands.failed.length > 0 ||
		d.rule_steps.length > 0
	);
}

/** How many things in it are worth a look: the figure beside Diagnostics on System. */
export function troubleCount(d: Diagnostics): number {
	return (
		d.plugins.filter((p) => p.health && p.health.state !== 'ok').length +
		d.broker.knocked_off.length +
		d.silent_devices.reduce((n, s) => n + s.devices.length, 0) +
		d.commands.unconfirmed.length +
		d.commands.failed.length +
		d.rule_steps.length
	);
}

const KEPT = 'hc.diag.count';
/** The last count this browser saw, if it is under `fresh` old: so System needn't gather it again. */
export function keptTrouble(now = Date.now(), fresh = 5 * 60_000): number | undefined {
	try {
		const k = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as {
			n: number;
			at: number;
		} | null;
		return k && now - k.at < fresh ? k.n : undefined;
	} catch {
		return undefined;
	}
}
export function keepTrouble(n: number, now = Date.now()): void {
	try {
		sessionStorage.setItem(KEPT, JSON.stringify({ n, at: now }));
	} catch {
		// Private browsing: the count is gathered again next visit.
	}
}

/** Unconfirmed and failed commands together, grouped by plugin, newest first. */
export function commandsByPlugin(d: Diagnostics['commands']) {
	const by = new Map<string, DiagCommand[]>();
	for (const c of [...d.failed, ...d.unconfirmed]) {
		const k = c.plugin_id ?? '';
		by.set(k, [...(by.get(k) ?? []), c]);
	}
	return [...by.entries()]
		.map(([plugin_id, list]) => ({
			plugin_id,
			list: list.sort((a, b) => b.sent_at.localeCompare(a.sent_at))
		}))
		.sort((a, b) => b.list.length - a.list.length || a.plugin_id.localeCompare(b.plugin_id));
}

/** A command that wasn't seen to work, in a line. */
export function commandText(c: DiagCommand): string {
	const who = c.device_name ?? c.device_id;
	const by = c.source === 'rule' ? 'from a rule' : c.source === 'api' ? 'from the app or API' : '';
	const what =
		c.status === 'failed'
			? `failed${c.message ? `: ${c.message}` : ''}`
			: 'no word back within 5 s';
	return [`${who} ${what}`, by].filter(Boolean).join(' · ');
}

/** Rule steps with trouble, grouped by rule, the rule with the most first. */
export function stepsByRule(steps: Diagnostics['rule_steps']) {
	const by = new Map<string, { rule_id: string; name: string; steps: typeof steps }>();
	for (const s of steps) {
		const g = by.get(s.rule_id) ?? {
			rule_id: s.rule_id,
			name: s.rule_name ?? s.rule_id,
			steps: []
		};
		g.steps.push(s);
		by.set(s.rule_id, g);
	}
	return [...by.values()]
		.map((g) => ({ ...g, steps: g.steps.sort((a, b) => b.run_at.localeCompare(a.run_at)) }))
		.sort((a, b) => b.steps.length - a.steps.length || a.name.localeCompare(b.name));
}

/** A restart homeCore made, and how it went. */
export function restartText(r: Diagnostics['restarts'][number], now = Date.now()): string {
	const how =
		r.result === 'knock_offs_stopped'
			? 'that fixed it'
			: r.result === 'knock_offs_continued'
				? 'something still pushes it off'
				: r.result === 'restart_failed'
					? 'the restart didn’t go through'
					: r.result === 'checking'
						? 'too soon to say whether it helped'
						: r.result.replace(/_/g, ' ');
	return `${momentOf(r.at, now)}: ${r.reason} · ${how}`;
}

// ---- a command sent from the app ----

/**
 * A card's few words for homeCore's warning on a command it sent anyway
 * (`PATCH /devices/{id}/state`'s `warning`): the whole sentence is long.
 */
export const shortWarning = (w: string) =>
	/can.t act/i.test(w) ? 'Sent, but it can’t act on it' : 'Sent, but it may not work';
