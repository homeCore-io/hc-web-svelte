/**
 * Running the system (A6): homeCore's log level in words, its log lines by
 * where they came from, the house's events in words with the noise folded,
 * and the audit as sentences — grouped, so a month of sign-ins is one line.
 */
import { reading } from './card.js';
import { byWhom } from './activity.js';
import { pluginLabel } from './inventory.js';
import { roleName } from './people.js';
import type { Change, Schema } from './devices.js';
import { isRunning, noticesOf, type PluginRecord } from './plugins.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// ---- the log level ----

/** What keeps the broker quiet; homeCore adds it to `[logging].level` itself. */
export const BROKER_QUIET = ['rumqttc::state=info', 'rumqttd=info'];
const LEVEL_WORDS = ['error', 'warn', 'info', 'debug', 'trace'];

export type Preset = 'quiet' | 'normal' | 'detailed';

export const PRESETS: { id: Preset; label: string; level: string; what: string }[] = [
	{ id: 'quiet', label: 'Quiet', level: 'warn', what: 'Warnings and errors only.' },
	{
		id: 'normal',
		label: 'Normal',
		level: 'info',
		what: 'What homeCore and its plugins do, as it happens.'
	},
	{
		id: 'detailed',
		label: 'Detailed',
		level: 'debug',
		what: 'Everything, for chasing a problem. Turn it back down afterwards.'
	}
];

/** The directive a preset sends — its level, with the broker kept quiet. */
export const directiveOf = (p: Preset) =>
	[PRESETS.find((x) => x.id === p)!.level, ...BROKER_QUIET].join(',');

export interface LevelReading {
	/** The preset it amounts to, or null for anything else. */
	preset: Preset | null;
	/** The level everything not named gets. */
	level: string | null;
	/** Something worth saying about how it's written, if anything. */
	note: string | null;
}

/** What a directive string amounts to. */
export function readLevel(directive: string): LevelReading {
	const parts = directive
		.split(',')
		.map((p) => p.trim())
		.filter(Boolean);
	const bare = parts.filter((p) => LEVEL_WORDS.includes(p.toLowerCase()));
	const targeted = parts.filter((p) => !bare.includes(p));
	const level = bare.length ? bare[bare.length - 1]!.toLowerCase() : null;
	const onlyBroker = targeted.every((t) => BROKER_QUIET.includes(t));
	const preset = PRESETS.find((p) => p.level === level)?.id ?? null;
	let note: string | null = null;
	if (bare.length > 1)
		note = `It says ${bare.map((b) => `“${b}”`).join(' and then ')} for everything. The last one wins, so it is really ${level}.`;
	else if (!onlyBroker)
		note = `Some parts of homeCore are set apart: ${targeted.filter((t) => !BROKER_QUIET.includes(t)).join(', ')}.`;
	else if (!BROKER_QUIET.every((b) => parts.includes(b)) && level && level !== 'info')
		note = 'The broker isn’t kept quiet, so it says a lot.';
	return { preset: bare.length === 1 && onlyBroker ? preset : null, level, note };
}

/**
 * A directive as homeCore's settings keep it: `[logging] level` and, per
 * module, `[logging.targets]` — "info,hc_core::engine=debug" is level info
 * and hc_core::engine at debug. Null when it says no level for everything.
 */
export function keptOf(
	directive: string
): { level: string; targets: Record<string, string> } | null {
	const parts = directive
		.split(',')
		.map((p) => p.trim())
		.filter(Boolean);
	const bare = parts.filter((p) => LEVEL_WORDS.includes(p.toLowerCase()));
	const level = bare.at(-1)?.toLowerCase();
	if (!level) return null;
	const targets: Record<string, string> = {};
	for (const p of parts) {
		const i = p.indexOf('=');
		if (i <= 0) continue;
		const lvl = p
			.slice(i + 1)
			.trim()
			.toLowerCase();
		if (LEVEL_WORDS.includes(lvl)) targets[p.slice(0, i).trim()] = lvl;
	}
	return { level, targets };
}

// ---- log lines ----

export interface LogLine {
	timestamp: string;
	level: string;
	target: string;
	message: string;
	fields?: Record<string, unknown>;
}

/** Where homeCore skipped lines because the page read too slowly. */
export interface LogGap {
	/** How many lines went by unsent. */
	skipped: number;
	/** When the page was told. */
	timestamp: string;
}

/** A row of the log: a line, or the mark where lines were skipped. */
export type LogEntry = LogLine | LogGap;

export const isGap = (e: LogEntry): e is LogGap => 'skipped' in e;

/**
 * One frame of homeCore's log stream, asked for with `notices=true`: a log
 * line, the notice that lines were skipped (`{"type":"lagged","dropped":N}`),
 * or null for anything else, such as a kind of notice this app does not know.
 * A notice is told from a line by `type`, which no line has.
 */
export function readLogFrame(data: string, now: Date = new Date()): LogEntry | null {
	let v: unknown;
	try {
		v = JSON.parse(data);
	} catch {
		return null;
	}
	if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
	const f = v as Record<string, unknown>;
	if ('type' in f) {
		const n = f.dropped;
		return f.type === 'lagged' && typeof n === 'number' && Number.isInteger(n) && n > 0
			? { skipped: n, timestamp: now.toISOString() }
			: null;
	}
	return typeof f.timestamp === 'string' &&
		typeof f.level === 'string' &&
		typeof f.target === 'string' &&
		typeof f.message === 'string'
		? (f as unknown as LogLine)
		: null;
}

/**
 * The log with more rows at its end, holding at most `keep`. Skipped marks
 * side by side become one, with the later time.
 */
export function addLogEntries(held: LogEntry[], more: LogEntry[], keep: number): LogEntry[] {
	const out = [...held];
	for (const e of more) {
		const last = out[out.length - 1];
		if (isGap(e) && last && isGap(last))
			out[out.length - 1] = { skipped: last.skipped + e.skipped, timestamp: e.timestamp };
		else out.push(e);
	}
	return out.slice(-keep);
}

/** What a skipped mark says. */
export function skippedText(n: number): string {
	return `${n === 1 ? 'One line' : `${n.toLocaleString('en-US')} lines`} skipped: the page fell behind`;
}

export const LOG_LEVELS = [
	{ id: 'error', label: 'Errors' },
	{ id: 'warn', label: 'Warnings and worse' },
	{ id: 'info', label: 'Info and worse' },
	{ id: 'debug', label: 'Everything' }
] as const;

/** Where a line came from, as a person names it. */
export function sourceOf(l: LogLine): string {
	const plugin = l.fields?.plugin_id;
	if (typeof plugin === 'string') return pluginLabel(plugin);
	// A library's line bridged from `log` carries its real target in a field.
	const target =
		l.target === 'log' && typeof l.fields?.['log.target'] === 'string'
			? (l.fields['log.target'] as string)
			: l.target;
	if (/^rumqtt/.test(target)) return 'the broker';
	if (/^(hc_|homecore)/.test(target) || target === 'log') return 'homeCore';
	return target.split('::')[0] ?? target;
}

/** A line's detail: where in the code, and its fields. */
export function detailOf(l: LogLine): string {
	return [...fieldsOf(l), l.target].join(' · ');
}

/** A line's fields as `name: value`, which say what its message is about. */
export function fieldsOf(l: Pick<LogLine, 'fields'>): string[] {
	return Object.entries(l.fields ?? {})
		.filter(([k]) => k !== 'plugin_id' && k !== 'message')
		.map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
}

/**
 * A line's message without what the log's own columns already say: a plugin's
 * line read back from its output starts with its time, level and module
 * ("2026-12-25T13:35:19.58Z  INFO hc_hue::api: Connected…"), which the row
 * shows beside it.
 */
export function plainMessage(message: string): string {
	const m =
		/^\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?\s+(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR)\s+(?:[A-Za-z_][\w-]*(?:::[\w-]+)*:\s+)?/.exec(
			message
		);
	return m ? message.slice(m[0].length) : message;
}

/** What a line says, for telling a repeat: its words without the `key=value` tail. */
const said = (message: string) =>
	plainMessage(message)
		.replace(/(?:\s+[\w.]+=(?:"[^"]*"|\S+))+\s*$/, '')
		.trim();

/**
 * Log lines with each message plain, and each said once: a plugin's line can
 * arrive twice, once as it logged it and once read back from its output, within
 * the same second (not always side by side). The first place is kept; of the
 * two, the copy whose fields came apart from its words.
 */
export function tidyLog<T extends Pick<LogLine, 'timestamp' | 'level' | 'message'>>(
	lines: T[]
): T[] {
	const out: T[] = [];
	const seen = new Map<string, number>();
	for (const l of lines) {
		const key = `${l.timestamp.slice(0, 19)} ${l.level.toLowerCase()} ${said(l.message)}`;
		const at = seen.get(key);
		if (at === undefined) {
			seen.set(key, out.length);
			out.push(l);
		} else if (
			plainMessage(l.message) === l.message &&
			plainMessage(out[at]!.message) !== out[at]!.message
		)
			out[at] = l;
	}
	return out.map((l) => {
		const message = plainMessage(l.message);
		return message === l.message ? l : { ...l, message };
	});
}

/** Whether a line is at `min` or worse. */
export function atLeast(level: string, min: string): boolean {
	const order = ['error', 'warn', 'info', 'debug', 'trace'];
	return order.indexOf(level.toLowerCase()) <= order.indexOf(min);
}

// ---- events, in words ----

export type EventKind = 'device' | 'rule' | 'command' | 'timer' | 'scene' | 'system' | 'warn';

export interface EventRow {
	key: string;
	at: string;
	kind: EventKind;
	/** Words, with names to show strong. */
	words: { t: string; strong?: boolean }[];
	/** A device's changed readings, each on its own: what it is, its value, which way it moved. */
	readings?: EventReading[];
	/** Who changed it, when someone did: "by Exhaust On at Close". */
	by?: string;
	room?: string;
	/** How many this row stands for, when folded. */
	count?: number;
	href?: string;
}

export interface EventReading {
	/** What it is, or nothing for a state said in a word ("on", "open"). */
	label?: string;
	value: string;
	/** Which way a number moved from the value before, when the event carries one. */
	dir: 'up' | 'down' | 'none';
}

export interface EventHouse {
	name(id: string): string | undefined;
	schema(id: string): Schema | undefined;
	room(id: string): string | undefined;
}

const s = (t: string) => ({ t, strong: true });
const p = (t: string) => ({ t });

/** Attributes that move without anyone doing anything — folded by default. */
export const NOISY =
	/^(rssi|lqi|signal|uptime|battery_volts|remaining_secs|power|current|voltage|energy|watts?)$|^last_|position|duration|elapsed|_ms$|_at$|_w$|_kwh$|_v$|_a$|screensaver/;

/** One event in words, or nothing for one that says nothing a person needs. */
export function eventRow(e: Json, house: EventHouse): EventRow | undefined {
	const at: string = e.timestamp ?? '';
	const name = (id: string, given?: string) => given ?? house.name(id) ?? id;
	const base = { at, room: e.device_id ? house.room(e.device_id) : undefined };
	switch (e.type) {
		case 'device_state_changed': {
			const schema = house.schema(e.device_id) ?? { attributes: {} };
			const changed: string[] = e.changed ?? [];
			const readings = changed
				.map((a): EventReading | undefined => {
					const v = reading(e.current ?? {}, schema as Schema, a);
					if (v === undefined) return undefined;
					const now = e.current?.[a];
					const was = e.previous?.[a];
					const dir =
						typeof now === 'number' && typeof was === 'number' && now !== was
							? now > was
								? 'up'
								: 'down'
							: 'none';
					return typeof now === 'boolean'
						? { value: v.toLowerCase(), dir }
						: { label: label(a), value: v, dir };
				})
				.filter((x): x is EventReading => !!x);
			const said = readings.map((r) => (r.label ? `${r.label} ${r.value}` : r.value));
			// On the page a label drops the unit its value already carries
			// ("Distance m 2 m"), and an address of a picture is not a reading.
			for (const r of readings)
				if (r.label)
					r.label = r.label.replace(/ (m|s|ms|secs?|pct|c|f|w|v|a|kwh|lux|db|dbm|b)$/i, '');
			const drawn = readings.filter((r) => !/^https?:\/\//.test(r.value));
			if (!said.length) return undefined;
			const who = byWhom(e.change as Change | undefined);
			return {
				...base,
				key: `d:${e.device_id}:${changed.join(',')}`,
				kind: 'device',
				words: [
					s(name(e.device_id, e.device_name)),
					p(`: ${said.join(', ')}`),
					...(who ? [p(` · ${who}`)] : [])
				],
				readings: drawn,
				...(who ? { by: who } : {}),
				href: `/settings/devices/${encodeURIComponent(e.device_id)}`
			};
		}
		case 'device_availability_changed':
			return {
				...base,
				key: `a:${e.device_id}`,
				kind: e.available ? 'device' : 'warn',
				words: [s(name(e.device_id, e.device_name)), p(e.available ? ' is back' : ' went offline')]
			};
		case 'rule_fired':
			return {
				...base,
				key: `r:${e.rule_id}`,
				kind: 'rule',
				words: [p('Rule '), s(e.rule_name || e.rule_id), p(' ran')],
				href: `/settings/automations/${encodeURIComponent(e.rule_id)}`
			};
		case 'action_failed':
			return {
				...base,
				key: `f:${e.rule_id}`,
				kind: 'warn',
				words: [
					p('Rule '),
					s(e.rule_name || e.rule_id),
					p(` couldn’t do step ${(e.action_index ?? 0) + 1}: ${e.error}`)
				],
				href: `/settings/automations/${encodeURIComponent(e.rule_id)}`
			};
		case 'device_command_sent': {
			const cmd =
				e.command && typeof e.command === 'object'
					? Object.entries(e.command as Record<string, unknown>)
							.filter(([k]) => !k.startsWith('_'))
							.map(([k, v]) => (k === 'action' ? String(v) : `${label(k)} ${String(v)}`))
							.join(', ')
					: String(e.command);
			return {
				...base,
				key: `c:${e.device_id}`,
				kind: 'command',
				words: [p('Sent to '), s(name(e.device_id, e.device_name)), p(`: ${cmd}`)]
			};
		}
		case 'device_command_unconfirmed': {
			// A command nothing was seen to act on: no state change and no
			// reply within 5 s, or the plugin said it failed.
			const failed = e.status === 'failed';
			return {
				...base,
				key: `u:${e.device_id}`,
				kind: 'warn',
				words: [
					p(failed ? 'Command to ' : 'Nothing happened after a command to '),
					s(name(e.device_id, e.device_name)),
					p(failed ? ` failed: ${e.message}` : ` (${e.message})`)
				],
				href: `/settings/devices/${encodeURIComponent(e.device_id)}`
			};
		}
		case 'scene_activated':
			return {
				...base,
				key: `s:${e.scene_id}`,
				kind: 'scene',
				words: [p('Scene '), s(e.scene_name), p(' ran')]
			};
		case 'mode_changed':
			return {
				...base,
				key: `m:${e.mode_id}`,
				kind: 'system',
				words: [s(e.mode_name), p(e.on ? ' began' : ' ended')]
			};
		case 'timer_state_changed': {
			const n = e.timer_name ?? name(e.timer_id);
			const st = String(e.state ?? '');
			const what =
				st === 'running' && e.remaining_secs
					? ` started, ${minutes(e.remaining_secs)}`
					: st === 'finished' || st === 'idle'
						? ' finished'
						: ` ${st}`;
			return { ...base, key: `t:${e.timer_id}`, kind: 'timer', words: [s(n), p(what)] };
		}
		case 'device_battery_low':
			return {
				...base,
				key: `b:${e.device_id}`,
				kind: 'warn',
				words: [
					s(name(e.device_id, e.device_name)),
					p(` battery low (${Math.round(e.battery_pct)}%)`)
				]
			};
		case 'alert_raised':
			return {
				...base,
				key: `al:${e.alert?.id}`,
				kind: 'warn',
				words: [p(e.alert?.message ?? 'An alert')]
			};
		case 'device_schema_changed':
			return {
				...base,
				key: `sc:${e.device_id}`,
				kind: 'system',
				words: [s(name(e.device_id)), p(' re-declared its controls')]
			};
		case 'plugin_status_changed':
			return {
				...base,
				key: `p:${e.plugin_id}`,
				kind: e.status === 'active' ? 'system' : 'warn',
				words: [p('Plugin '), s(pluginLabel(e.plugin_id)), p(` is ${e.status}`)]
			};
		case 'system_alert':
			return { ...base, key: `sys:${e.message}`, kind: 'warn', words: [p(e.message)] };

		// ---- things added, changed, removed (0.1.x had no words for these) ----
		case 'device_added': {
			const id = e.device?.device_id ?? '';
			return {
				...base,
				room: house.room(id),
				key: `da:${id}`,
				kind: 'device',
				words: [s(e.device?.name_override ?? e.device?.name ?? name(id)), p(' was added')],
				href: `/settings/devices/${encodeURIComponent(id)}`
			};
		}
		case 'device_removed':
			return {
				...base,
				key: `dr:${e.device_id}`,
				kind: 'device',
				words: [s(name(e.device_id)), p(' was removed')]
			};
		case 'device_name_changed':
			return {
				...base,
				key: `dn:${e.device_id}`,
				kind: 'device',
				words: [s(e.previous_name ?? name(e.device_id)), p(' is now called '), s(e.current_name)],
				href: `/settings/devices/${encodeURIComponent(e.device_id)}`
			};
		case 'device_metadata_changed': {
			const id = e.device?.device_id ?? '';
			return {
				...base,
				room: house.room(id),
				key: `dm:${id}`,
				kind: 'device',
				words: [s(e.device?.name_override ?? e.device?.name ?? name(id)), p('’s details changed')],
				href: `/settings/devices/${encodeURIComponent(id)}`
			};
		}
		case 'device_battery_recovered':
			return {
				...base,
				key: `br:${e.device_id}`,
				kind: 'device',
				words: [
					s(name(e.device_id, e.device_name)),
					p(` battery is fine again (${Math.round(e.battery_pct)}%)`)
				]
			};
		case 'alert_cleared':
			return {
				...base,
				key: `ac:${e.alert_id}`,
				kind: 'device',
				words: [s(name(e.device_id)), p(' no longer needs attention')]
			};
		case 'room_changed':
			return {
				...base,
				key: `rc:${e.room?.id}`,
				kind: 'system',
				words: [p('Room '), s(e.room?.name ?? 'a room'), p(' changed')]
			};
		case 'room_removed':
			return {
				...base,
				key: `rr:${e.room_id}`,
				kind: 'system',
				words: [p(e.merged_into ? 'A room was merged into another' : 'A room was removed')]
			};
		case 'scene_changed':
			return {
				...base,
				key: `scc:${e.scene?.id}`,
				kind: 'scene',
				words: [p('Scene '), s(e.scene?.name ?? 'a scene'), p(' changed')]
			};
		case 'scene_removed':
			return {
				...base,
				key: `scr:${e.scene_id}`,
				kind: 'scene',
				words: [p('A scene was removed')]
			};
		case 'rule_changed':
			return {
				...base,
				key: `rch:${e.rule?.id}`,
				kind: 'rule',
				words: [p('Rule '), s(e.rule?.name ?? 'a rule'), p(' changed')],
				href: e.rule?.id ? `/settings/automations/${encodeURIComponent(e.rule.id)}` : undefined
			};
		case 'rule_removed':
			return {
				...base,
				key: `rrm:${e.rule_id}`,
				kind: 'rule',
				words: [p('A rule was deleted')]
			};
		case 'rule_evaluation_failed':
			return {
				...base,
				key: `ref:${e.rule_id}`,
				kind: 'warn',
				words: [
					p('Rule '),
					s(e.rule_name || e.rule_id),
					p(` couldn’t check whether to run: ${e.reason ?? 'no reason given'}`)
				],
				href: `/settings/automations/${encodeURIComponent(e.rule_id)}`
			};
		case 'plugin_registered':
			return {
				...base,
				key: `pr:${e.plugin_id}`,
				kind: 'system',
				words: [p('Plugin '), s(pluginLabel(e.plugin_id)), p(' connected')]
			};
		case 'plugin_offline':
			return {
				...base,
				key: `po:${e.plugin_id}`,
				kind: 'warn',
				words: [p('Plugin '), s(pluginLabel(e.plugin_id)), p(' went offline')]
			};
		case 'plugin_capabilities':
			return {
				...base,
				key: `pc:${e.plugin_id}`,
				kind: 'system',
				words: [p('Plugin '), s(pluginLabel(e.plugin_id)), p(' re-declared what it can do')]
			};
		// homeCore's own housekeeping (a schedule's tick, a run asked for, a
		// plugin saying it's still there): not news.
		case 'custom':
		case 'plugin_heartbeat':
		// The stream's own frames: the house as it stands, or "you fell behind".
		case 'snapshot':
		case 'lagged':
			return undefined;
		default:
			return {
				...base,
				key: `?:${e.type}`,
				kind: 'system',
				words: [p(String(e.type ?? 'something').replace(/_/g, ' '))]
			};
	}
}

/**
 * Fold the noise: a reading that changes all the time becomes one line per
 * device and reading ("power — 30 in 9 minutes"), and controls a device
 * keeps re-declaring become one warning. Everything else stands.
 */
export function folded(rows: EventRow[], noisy: (r: EventRow) => boolean): EventRow[] {
	const out: EventRow[] = [];
	const groups = new Map<string, EventRow>();
	for (const r of rows) {
		const fold = noisy(r) || r.key.startsWith('sc:');
		if (!fold) {
			out.push(r);
			continue;
		}
		const g = groups.get(r.key);
		if (g) {
			g.count = (g.count ?? 1) + 1;
			continue;
		}
		const first = { ...r, count: 1 };
		groups.set(r.key, first);
		out.push(first);
	}
	for (const g of groups.values()) {
		const n = g.count ?? 1;
		if (g.key.startsWith('sc:')) {
			if (n < 2) continue;
			g.kind = 'warn';
			g.words = [...g.words.slice(0, 1), p(` re-declared its controls ${n} times`)];
		} else {
			// A reading's value is the noise; say what moved, and how often.
			const attrs = g.key.split(':').slice(2).join(':').split(',').filter(Boolean);
			g.words = [
				...g.words.slice(0, 1),
				p(`: ${[...new Set(attrs.map(label))].join(', ')} changed${n > 1 ? ` ${n} times` : ''}`)
			];
		}
	}
	return out;
}

/** Whether a device row is only noisy readings. */
export const onlyNoise = (e: Json) =>
	e?.type === 'device_state_changed' &&
	(e.changed ?? []).length > 0 &&
	(e.changed as string[]).every((a) => NOISY.test(a));

function label(name: string): string {
	// "media_position_updated_at" changing is the position changing.
	const w = name
		.replace(/_updated_at$/, '')
		.replace(/_(pct|secs|w|kwh)$|(?<=^current)_a$/, '')
		.replace(/[_.]+/g, ' ');
	return w[0]!.toUpperCase() + w.slice(1);
}

const minutes = (secs: number) => (secs >= 60 ? `${Math.round(secs / 60)} min` : `${secs} s`);

// ---- the audit, in words ----

export interface AuditEntry {
	id: number;
	ts: string;
	actor_type: string;
	actor_id: string | null;
	actor_label: string;
	event_type: string;
	target_kind: string | null;
	target_id: string | null;
	ip: string | null;
	user_agent: string | null;
	result: 'success' | 'denied' | 'error';
	detail: Record<string, unknown>;
}

/** Who did it, as a person names them. */
export function whoOf(a: AuditEntry): string {
	const l = a.actor_label;
	if (a.actor_type === 'system') return 'homeCore';
	if (a.actor_type === 'local_admin') return 'the admin console';
	if (a.actor_type === 'ip_whitelist') return 'a trusted address';
	if (l.startsWith('user:')) return l.slice(5);
	if (l.startsWith('api_key:')) return `the key “${l.slice(8)}”`;
	if (l.startsWith('attempted_username:')) return `someone as “${l.slice(19)}”`;
	return l || 'someone';
}

const THING: Record<string, string> = {
	automation: 'the rule',
	automation_group: 'the rule group',
	device: 'the device',
	helper: 'the helper',
	mode: 'the mode',
	area: 'the room',
	scene: 'the scene',
	alert_rule: 'the alert rule',
	plugin: 'the plugin',
	plugin_runtime: 'a plugin runtime',
	calendar: 'the calendar',
	api_key: 'the API key',
	display: 'the display',
	user: 'the account'
};

const VERB: Record<string, string> = {
	created: 'made',
	updated: 'changed',
	deleted: 'removed',
	removed: 'removed',
	copied: 'copied',
	imported: 'imported',
	revoked: 'revoked',
	rotated: 'gave a new secret to',
	installed: 'installed',
	started: 'started',
	stopped: 'stopped',
	restarted: 'restarted',
	uninstalled: 'removed',
	enabled: 'turned on',
	disabled: 'turned off',
	merged: 'merged',
	fetched: 'added',
	uploaded: 'uploaded',
	approved: 'let in',
	denied: 'turned away'
};

/** One audit entry as a sentence: who, then what they did to what. */
export function auditWords(a: AuditEntry): { t: string; strong?: boolean }[] {
	const who = s(whoOf(a));
	const d = a.detail ?? {};
	const looksLikeId = (x: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(x);
	const name =
		typeof d.name === 'string'
			? d.name
			: typeof d.label === 'string'
				? d.label
				: a.target_id && !looksLikeId(a.target_id) && a.target_kind !== 'system'
					? a.target_id
					: undefined;
	const named = (thing: string) => (name ? [p(` ${thing} `), s(name)] : [p(` ${thing}`)]);
	const ok = a.result === 'success';
	const [area = '', verb = ''] = a.event_type.split(/\.(.*)/s);
	switch (a.event_type) {
		case 'auth.login':
			return ok ? [who, p(' signed in')] : [who, p(' couldn’t sign in: wrong password')];
		case 'auth.refresh':
			return [who, p(' kept a session going')];
		case 'auth.refresh.reuse':
			return [who, p('’s old session was used again, and refused')];
		case 'auth.pin_session':
			return [who, p(' unlocked a display with their PIN')];
		case 'auth.pin_failed':
			return [p('A wrong PIN at a display')];
		case 'user.password_changed':
			return [who, p(' changed their password')];
		case 'user.password_reset':
			return [who, p(' set a new password for an account')];
		case 'user.role_changed':
			return [
				who,
				p(
					` changed someone from ${roleName(String(d.from ?? '')).toLowerCase()} to ${roleName(String(d.to ?? '')).toLowerCase()}`
				)
			];
		case 'user.pin_set':
			return [who, p(' set their PIN')];
		case 'user.pin_cleared':
			return [who, p(d.by_admin ? ' cleared someone’s PIN' : ' removed their PIN')];
		case 'user.created':
			return [who, p(' added an account')];
		case 'user.deleted':
			return [who, p(' removed an account')];
		case 'automation.bulk_changed':
			return [who, p(` changed ${String(d.count ?? 'several')} rules at once`)];
		case 'device.brought_back':
			return [who, p(' brought back'), ...named('the device')];
		case 'device.bulk_updated':
			return [who, p(` moved ${String(d.count ?? 'several')} devices`)];
		case 'device.bulk_deleted':
			return [who, p(` removed ${String(d.count ?? 'several')} devices`)];
		case 'area.devices_set':
			return [who, p(' changed which devices are in'), ...named('the room')];
		case 'plugin.installed': {
			// What was installed and where it came from (core 0.3.26): an update
			// names the version it went to.
			const version = typeof d.version === 'string' ? d.version : '';
			const from = typeof d.source_name === 'string' ? ` from ${d.source_name}` : '';
			return typeof d.replaced === 'string'
				? [who, p(' updated'), ...named('the plugin'), p(`${version && ` to ${version}`}${from}`)]
				: [who, p(' installed'), ...named('the plugin'), p(`${version && ` ${version}`}${from}`)];
		}
		case 'source.previewed':
			return [who, p(' looked at'), ...named('the plugin source')];
		case 'source.added':
			return [who, p(' added'), ...named('the plugin source')];
		case 'source.removed':
			return [who, p(' removed'), ...named('the plugin source')];
		case 'source.refreshed':
			return [who, p(' read'), ...named('the plugin source'), p(' again')];
		case 'source.turned_on':
			return [who, p(' turned on'), ...named('the plugin source')];
		case 'source.turned_off':
			return [who, p(' turned off'), ...named('the plugin source')];
		case 'source.key_confirmed':
			return [who, p(' accepted the new signing key of'), ...named('the plugin source')];
		case 'plugin.config_updated':
			return [who, p(' changed the settings of'), ...named('the plugin')];
		case 'plugin.action_run':
			return [who, p(` ran “${String(d.action ?? 'an action')}” on`), ...named('the plugin')];
		case 'plugin.devices_removed':
			return [who, p(' removed the devices of'), ...named('the plugin')];
		case 'plugin.log_level_changed':
			return [who, p(' changed how much'), ...named('a plugin'), p(' logs')];
		case 'plugin.uncontained':
			return [who, p(' turned containment off for'), ...named('the plugin')];
		case 'plugin.contained':
			return [who, p(' turned containment on for'), ...named('the plugin')];
		case 'plugin.uninstalled':
			return [who, p(' uninstalled'), ...named('the plugin')];
		case 'plugin_runtime.added':
			return [who, p(' added'), ...named('the plugin runtime')];
		case 'plugin_runtime.removed':
			return [who, p(' removed'), ...named('the plugin runtime')];
		case 'plugin_runtime.login_reset':
			return [who, p(' reset the login of'), ...named('the plugin runtime')];
		case 'plugin_runtime.token_issued':
			return [who, p(' made a join token for a plugin runtime')];
		case 'system.log_level_changed':
			return [who, p(` set homeCore’s log to “${String(d.level ?? '')}”`)];
		case 'system.config_updated':
			return [who, p(' changed homeCore’s settings')];
		case 'system.backup_created':
			return [who, p(' took a backup')];
		case 'system.restore_staged':
			return [who, p(' put a backup in place for the next restart')];
		case 'system.restore_completed':
			return ok
				? [who, p(' started from a restored backup')]
				: [who, p(' couldn’t put a restored backup in place')];
		case 'system.restart_requested':
			return [who, p(' restarted homeCore')];
		case 'broker.deny_added':
			return name
				? [who, p(' refused '), s(name), p(' at the broker')]
				: [who, p(' refused a connection at the broker')];
		case 'broker.deny_removed':
			return name
				? [who, p(' let '), s(name), p(' connect to the broker again')]
				: [who, p(' removed a broker refusal')];
		case 'notify.test':
			return [who, p(' sent a test notification')];
		case 'api_key.created':
			return [who, p(' made'), ...named('the API key')];
		case 'display.created':
			return [who, p(' set up'), ...named('the display')];
	}
	const thing = THING[thingOf(a, area)];
	if (thing && verb === 'updated') {
		if (typeof d.enabled === 'boolean' && (d.fields as string[] | undefined)?.length === 1)
			return [who, p(d.enabled ? ' turned on' : ' turned off'), ...named(thing)];
		if (typeof d.renamed_to === 'string')
			return [who, p(' renamed'), ...named(thing), p(' to '), s(d.renamed_to)];
	}
	const v = VERB[verb];
	if (thing && v) return [who, p(` ${v}`), ...named(thing)];
	return [who, p(`: ${a.event_type}`)];
}

function thingOf(a: AuditEntry, area: string): string {
	if (area === 'helper' || area === 'mode') return area;
	return a.target_kind ?? area;
}

export type AuditFilter = 'all' | 'changes' | 'signins' | 'refused';

export function auditMatches(a: AuditEntry, f: AuditFilter): boolean {
	const signin = /^auth\./.test(a.event_type);
	if (f === 'signins') return signin;
	if (f === 'refused') return a.result !== 'success';
	if (f === 'changes') return !signin && a.result === 'success';
	return true;
}

export interface AuditRow {
	key: string;
	first: AuditEntry;
	/** Every entry this row stands for, newest first. */
	all: AuditEntry[];
}

/**
 * Group repeats: the same person doing the same routine thing (signing in,
 * keeping a session) on the same day is one row. Changes always stand alone.
 */
export function auditRows(entries: AuditEntry[], tz?: string): AuditRow[] {
	const day = (ts: string) => new Date(ts).toLocaleDateString('en-CA', { timeZone: tz });
	const routine = (a: AuditEntry) =>
		a.event_type === 'auth.login' || a.event_type === 'auth.refresh';
	const out: AuditRow[] = [];
	for (const a of entries) {
		const key = `${a.event_type}|${a.actor_label}|${a.result}|${day(a.ts)}`;
		const last = out[out.length - 1];
		if (last && routine(a) && last.key === key) {
			last.all.push(a);
			continue;
		}
		out.push({ key, first: a, all: [a] });
	}
	return out;
}

// ---- the plugins, at a glance ----

export interface PluginHealth {
	running: number;
	/** Turned on. */
	all: number;
	off: number;
	/** Turned on or running, and saying something is wrong: an error or a warning. */
	trouble: number;
}

/** How the plugins are, for System's tile: running, and how many need a look. */
export function pluginHealth(list: PluginRecord[]): PluginHealth {
	return {
		running: list.filter(isRunning).length,
		all: list.filter((p) => p.enabled).length,
		off: list.filter((p) => !p.enabled).length,
		trouble: list.filter(
			(p) =>
				(p.enabled || p.status === 'active') &&
				noticesOf(p).some((n) => n.level === 'error' || n.level === 'warning')
		).length
	};
}

/** The tile's line under the count: "All well" only when none needs a look. */
export function pluginHealthLine(h: PluginHealth): string {
	const parts: string[] = [];
	if (h.running < h.all) parts.push('Some aren’t running');
	if (h.trouble) parts.push(`${h.trouble} ${h.trouble === 1 ? 'needs' : 'need'} a look`);
	if (parts.length === 0) parts.push('All well');
	if (h.off) parts.push(`${h.off} turned off`);
	return parts.join(' · ');
}

// ---- memory over the day (System) ----

/** Bytes as a short size for a difference: "12 MB", "640 KB". */
function roughSize(bytes: number): string {
	const mb = bytes / 1_000_000;
	return mb >= 1 ? `${Math.round(mb)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

const spanText = (ms: number) =>
	ms < 3_600_000
		? `${Math.max(1, Math.round(ms / 60_000))} min`
		: `${Math.round(ms / 3_600_000)} h`;

/**
 * How homeCore's memory has moved over the notes kept: "Steady over 9 h",
 * "Up 12 MB over 9 h". Steady under 5% either way; with fewer than two
 * notes there is no trend to say yet.
 */
export function memoryTrend(history: { at: string; bytes: number }[] | undefined): string {
	if (!history || history.length < 2) return 'Trend shows after a few minutes';
	const first = history[0]!;
	const last = history[history.length - 1]!;
	const over = spanText(Date.parse(last.at) - Date.parse(first.at));
	const change = last.bytes - first.bytes;
	if (first.bytes <= 0 || Math.abs(change) / first.bytes < 0.05) return `Steady over ${over}`;
	return `${change > 0 ? 'Up' : 'Down'} ${roughSize(Math.abs(change))} over ${over}`;
}

/** The notes as an SVG polyline's points in a `w` by `h` box; '' with fewer than two. */
export function sparkPoints(values: number[], w: number, h: number): string {
	if (values.length < 2) return '';
	const min = Math.min(...values);
	const max = Math.max(...values);
	const range = max - min || 1;
	return values
		.map((v, i) => {
			const x = (i / (values.length - 1)) * w;
			// A flat line sits in the middle, not on the floor.
			const y = max === min ? h / 2 : h - 1 - ((v - min) / range) * (h - 2);
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}

/** The lengths of history the stepper moves through, in days; 0 keeps all of it. */
export const HISTORY_STEPS = [7, 14, 30, 60, 90, 180, 365, 0];

/** The step before or after `days`; a length not on the list moves to its nearest neighbor. */
export function historyStep(days: number, by: 1 | -1): number {
	const at = HISTORY_STEPS.indexOf(days);
	if (at >= 0) return HISTORY_STEPS[Math.min(HISTORY_STEPS.length - 1, Math.max(0, at + by))]!;
	const limited = HISTORY_STEPS.filter((d) => d > 0);
	if (by > 0) return limited.find((d) => d > days) ?? 0;
	return [...limited].reverse().find((d) => d < days) ?? limited[0]!;
}
