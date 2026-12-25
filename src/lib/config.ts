/**
 * homecore.toml through homeCore's API (admin only): the descriptor that
 * says how to show it, the file and its parsed view, and the three ways to
 * write it — a patch of fields, a whole array of tables, or the raw file.
 */
import { json, type Descriptor, type Field } from './descriptor.js';

export interface Config {
	raw: string;
	parsed: Record<string, unknown>;
	path: string;
}

async function said(res: Response): Promise<string> {
	if (res.status === 401 || res.status === 403) return 'Only admins can change the configuration.';
	const body = (await res.json().catch(() => ({}))) as { error?: unknown };
	return typeof body.error === 'string' ? body.error : `homeCore said no (${res.status}).`;
}

/** The descriptor and the file, or what went wrong. */
export async function loadConfig(): Promise<{ descriptor: Descriptor; config: Config } | string> {
	try {
		const [d, c] = await Promise.all([
			fetch('/api/v1/system/config/descriptor'),
			fetch('/api/v1/system/config')
		]);
		if (!d.ok) return said(d);
		if (!c.ok) return said(c);
		const { descriptor } = (await d.json()) as { descriptor: Descriptor };
		return { descriptor, config: (await c.json()) as Config };
	} catch {
		return 'homeCore is not answering.';
	}
}

export type ConfigWrite =
	| { patch: Record<string, Record<string, unknown>> }
	| { array_of_tables: { section: string; items: unknown[] } }
	| { raw: string };

/** Writes homecore.toml; null when done. homeCore reads it again only when it restarts. */
export async function putConfig(body: ConfigWrite): Promise<string | null> {
	try {
		const res = await fetch('/api/v1/system/config', {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: json(body)
		});
		return res.ok ? null : said(res);
	} catch {
		return 'homeCore is not answering.';
	}
}

/** Asks homeCore to restart; null when it has agreed to. */
export async function restart(): Promise<string | null> {
	try {
		const res = await fetch('/api/v1/system/restart', { method: 'POST' });
		return res.ok ? null : said(res);
	} catch {
		return 'homeCore is not answering.';
	}
}

const SECRETISH = /(password|passwd|token|secret|api_key|_key)$/i;

function secretNames(d: Descriptor): Set<string> {
	const names = new Set<string>();
	const visit = (f: Field) => {
		if ((f.secret || f.kind === 'secret') && f.key) names.add(f.key.split('.').pop()!);
		if (Array.isArray(f.item)) f.item.forEach(visit);
	};
	d.sections.forEach((s) => s.fields.forEach(visit));
	return names;
}

/** The file with secret values hidden, for reading over a shoulder. */
export function maskSecrets(raw: string, d: Descriptor): string {
	const names = secretNames(d);
	return raw
		.split('\n')
		.map((line) => {
			const m = /^(\s*)([A-Za-z0-9_.-]+)(\s*=\s*)(.+)$/.exec(line);
			if (!m) return line;
			const name = m[2]!.split('.').pop()!;
			if (!names.has(name) && !SECRETISH.test(name)) return line;
			return `${m[1]}${m[2]}${m[3]}"••••••••"`;
		})
		.join('\n');
}

// ---- the Configuration page's own reading of the form ----

/** A setting that holds a port to listen on. */
export const isPort = (f: Field): f is Field & { key: string } =>
	f.key !== undefined && (f.kind === 'port' || /(^|[._])port$/.test(f.key));

/** A whole port number, or `undefined` for anything else (empty, 0, text). */
export function portOf(v: unknown): number | undefined {
	const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
	return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : undefined;
}

/**
 * Port settings that ask for the same number, by key: each names the label
 * of the other. `get` gives a setting's value as it would be saved.
 */
export function portClashes(
	fields: Field[],
	get: (key: string) => unknown
): Record<string, string> {
	const byPort = new Map<number, (Field & { key: string })[]>();
	for (const f of fields) {
		if (!isPort(f)) continue;
		const n = portOf(get(f.key) ?? f.default);
		if (n === undefined) continue;
		byPort.set(n, [...(byPort.get(n) ?? []), f]);
	}
	const out: Record<string, string> = {};
	for (const [n, same] of byPort) {
		if (same.length < 2) continue;
		for (const f of same) {
			const other = same.find((o) => o !== f)!;
			out[f.key] = `Port ${n} is also ${other.label ?? other.key}.`;
		}
	}
	return out;
}

/** Whether a field answers a search: its label, key or help holds every word. */
export function fieldMatches(f: Field, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return true;
	const text = [f.label, f.key, f.help, f.text].filter(Boolean).join(' ').toLowerCase();
	return words.every((w) => text.includes(w));
}

/** Whether a section's own name or help answers a search. */
export function sectionMatches(s: { title: string; help?: string }, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const text = `${s.title} ${s.help ?? ''}`.toLowerCase();
	return words.length === 0 || words.every((w) => text.includes(w));
}

/** The address the house is reached at from the network; IPv6 goes in brackets. */
export function houseAddress(lan: string | null | undefined, port: unknown): string | undefined {
	const n = portOf(port);
	if (!lan || n === undefined) return undefined;
	return `http://${lan.includes(':') ? `[${lan}]` : lan}:${n}`;
}

/** The groups the sections are listed under, in order; a section not named here goes under "More". */
const GROUPS: [string, string[]][] = [
	['Reaching homeCore', ['server', 'broker', 'auth', 'auth.admin_uds']],
	['The house', ['location', 'alerts', 'battery', 'lifecycle']],
	['Keeping things', ['storage', 'backup', 'directories']],
	['Plugins', ['registry', 'plugin_runtimes']],
	['Sending out', ['influx', 'metrics']],
	['Logging', ['logging']]
];

/** A section's name in the list: short, since its group says the rest. */
const SHORT: Record<string, string> = {
	auth: 'Sign-in',
	directories: 'Folders',
	registry: 'Registry',
	plugin_runtimes: 'Runtimes',
	influx: 'InfluxDB',
	metrics: 'Prometheus',
	logging: 'Levels',
	'logging.stderr': 'Console',
	'logging.file': 'File',
	'logging.rules_file': 'Automations file',
	'logging.syslog': 'Syslog',
	'logging.stream': 'Live stream'
};

/** A section's name as shown: homeCore's, without dashes or ampersands. */
export function sectionName(s: { id: string; title: string }, short = false): string {
	if (short && SHORT[s.id]) return SHORT[s.id]!;
	return s.title
		.replace(/\s*[—–]\s*/g, ': ')
		.replace(/\s*&\s*/g, ' and ')
		.trim();
}

/** Sections under their group headings, in the groups' order; empty groups are left out. */
export function groupSections<T extends { id: string }>(
	sections: T[]
): { name: string; sections: T[] }[] {
	const groupOf = (id: string) =>
		(GROUPS.find(([, ids]) => ids.includes(id)) ??
			GROUPS.find(([, ids]) => ids.some((g) => id.startsWith(`${g}.`))))?.[0] ?? 'More';
	const out: { name: string; sections: T[] }[] = [];
	for (const name of [...GROUPS.map(([n]) => n), 'More']) {
		const ids = GROUPS.find(([n]) => n === name)?.[1] ?? [];
		const mine = sections
			.filter((s) => groupOf(s.id) === name)
			.sort((a, b) => {
				const ia = ids.indexOf(a.id);
				const ib = ids.indexOf(b.id);
				return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
			});
		if (mine.length > 0) out.push({ name, sections: mine });
	}
	return out;
}

/** Who can reach homeCore, from its listen address: this machine, the network, or one address. */
export function reach(host: unknown): 'local' | 'all' | 'one' {
	const h = typeof host === 'string' ? host.trim() : '';
	if (h === '127.0.0.1' || h === 'localhost' || h === '::1') return 'local';
	if (h === '0.0.0.0' || h === '::' || h === '') return 'all';
	return 'one';
}
