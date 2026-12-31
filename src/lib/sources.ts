/**
 * Plugin sources (core 0.3.26): where the Catalog finds plugins beside
 * homeCore's own registry, and what the app says about a plugin that came
 * from one. Words and choices only; the pages draw them.
 *
 * A source lists plugins, it does not make them. homeCore's own is reviewed;
 * every other source's plugins are marked as not reviewed by homeCore.
 */
import { call } from './pluginAdmin.js';
import { compareVersions, type Notice, type PluginRecord, type RegistryPlugin } from './plugins.js';
import { DOCS } from './docs.js';
import { agoOf } from './when.js';

/** Where the app explains sources. */
export const SOURCES_DOCS = `${DOCS}/plugins/sources`;

export type SourceKind = 'official' | 'community' | 'other';

export interface SourceProblem {
	code: string;
	message: string;
	remedy: string;
}

/** A source as Settings lists it (`GET /sources`). */
export interface Source {
	id: string;
	name: string;
	kind: string;
	url?: string;
	description?: string;
	rules?: string;
	contact?: string;
	key_id?: string;
	fingerprint?: string;
	fingerprint_short?: string;
	enabled: boolean;
	/** Written in homecore.toml: changed there, not here. */
	declared?: boolean;
	removable?: boolean;
	added_at?: string;
	added_by?: string;
	accepted_at?: string;
	checked_at?: string;
	status: 'ok' | 'off' | 'problem' | 'stale' | 'not_read' | string;
	problem?: SourceProblem | null;
	plugins?: number | null;
	/** Entries the source lists that homeCore left out. */
	left_out?: number;
	/** The key the source signs with now, when it is not the confirmed one. */
	new_key?: { fingerprint: string; fingerprint_short: string } | null;
}

/** A source on offer that is not added. */
export interface Suggested {
	name: string;
	url: string;
	kind: string;
	description?: string;
}

/** What a source's address gave, before it is added (`POST /sources/preview`). */
export interface Preview {
	url: string;
	id: string;
	name: string;
	kind: string;
	description?: string;
	rules?: string;
	contact?: string;
	key_id?: string;
	fingerprint: string;
	fingerprint_short: string;
	plugins: number;
	skipped: number;
	statement: string;
}

/** A source as the Catalog names it. */
export interface CatalogSource {
	id: string;
	name: string;
	kind: string;
	enabled: boolean;
	status: string;
	problem?: SourceProblem | null;
}

/** What a source offers and the Catalog does not show. */
export interface Hidden {
	id: string;
	name: string;
	/** What it is, as its source says (core 0.3.26). */
	description?: string;
	source: { id: string; name: string };
	code: 'official_id' | 'other_source' | 'no_build' | 'all_withdrawn' | string;
	reason: string;
}

export interface Asks {
	devices?: string[];
	listen?: number[];
}

// ---- the API ----

const one = (id: string) => `/sources/${encodeURIComponent(id)}`;

export const loadSources = () =>
	call<{ sources: Source[]; suggested: Suggested[] }>('GET', '/sources');
export const previewSource = (url: string) => call<Preview>('POST', '/sources/preview', { url });
export const addSource = (url: string, fingerprint: string) =>
	call<Source>('POST', '/sources', { url, fingerprint });
export const setSourceEnabled = (id: string, enabled: boolean) =>
	call<Source>('PATCH', one(id), { enabled });
export const confirmSourceKey = (id: string, fingerprint: string) =>
	call<Source>('PATCH', one(id), { accept_key: fingerprint });
export const removeSource = (id: string) =>
	call<{ removed: string; plugins_kept: string[] }>('DELETE', one(id));
export const refreshSource = (id: string, acceptChanged = false) =>
	call<Source>('POST', `${one(id)}/refresh`, { accept_changed: acceptChanged });
/** Keep a plugin to its own folder, or let it out (`PATCH /plugins/{id}`). */
export const setContained = (id: string, contained: boolean) =>
	call<{
		plugin_id: string;
		contained: boolean;
		containment?: PluginRecord['containment'];
		containment_pending?: boolean;
	}>('PATCH', `/plugins/${encodeURIComponent(id)}`, { contained });

// ---- a source, in words ----

const kindOf = (kind: string | undefined): SourceKind =>
	kind === 'official' || kind === 'community' ? kind : 'other';

/** The badge every Catalog card and source row carries. */
export function sourceBadge(source: { kind?: string } | null | undefined): {
	word: string;
	kind: SourceKind;
	/** The chip's color (`hc-state`): green for homeCore's own, blue, purple. */
	tone: 'good' | 'info' | 'media';
} {
	const kind = source ? kindOf(source.kind) : 'official';
	return {
		kind,
		word: kind === 'official' ? 'homeCore' : kind === 'community' ? 'Community' : 'Other source',
		tone: kind === 'official' ? 'good' : kind === 'community' ? 'info' : 'media'
	};
}

/** The host of a source's address, as a person reads it. */
export function hostOf(url: string | undefined): string {
	if (!url) return '';
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

/** "Dec 30", in this browser's words; empty when the date isn't one. */
export function shortDay(at: string | undefined, locale?: string): string {
	if (!at) return '';
	const d = new Date(at);
	return Number.isNaN(d.getTime())
		? ''
		: d.toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** The line under a source's name: what it is, and who added it. */
export function sourceLine(s: Source, locale?: string): string {
	const kind = kindOf(s.kind);
	if (kind === 'official') return 'Built, signed and reviewed by homeCore. Always on.';
	const added = s.declared
		? 'Written in homecore.toml.'
		: s.added_by
			? `Added ${
					// Someone let in by address, with no account: homeCore names no person.
					s.added_by === 'whitelist' ? 'from a trusted address' : `by ${s.added_by}`
				}${shortDay(s.added_at, locale) ? ` on ${shortDay(s.added_at, locale)}` : ''}.`
			: '';
	const what =
		kind === 'community'
			? 'Listed by their authors. Not reviewed by homeCore.'
			: 'Run by someone else. Not reviewed by homeCore.';
	return added ? `${what} ${added}` : what;
}

/**
 * The letter on a source's mark. homeCore's community list is "C" wherever it
 * shows (offered, looked at, added), not the "h" of its name; another source
 * is its name's first letter.
 */
export function sourceInitial(s: { name: string; kind?: string }): string {
	if (kindOf(s.kind) === 'community') return 'C';
	return (s.name.trim().slice(0, 1) || '?').toUpperCase();
}

/** How a source is doing, as its row's tag. */
export function sourceStatus(s: Pick<Source, 'status' | 'plugins' | 'problem'>): {
	word: string;
	tone: 'good' | 'off' | 'bad' | 'on';
} {
	switch (s.status) {
		case 'ok':
			return { word: 'Up to date', tone: 'good' };
		case 'off':
			return { word: 'Off', tone: 'off' };
		case 'stale':
			return { word: 'Out of date', tone: 'on' };
		case 'not_read':
			return { word: 'Not read yet', tone: 'off' };
		default:
			return {
				word: s.problem?.code === 'key_changed' ? 'New key to confirm' : 'Needs attention',
				tone: 'bad'
			};
	}
}

/** What can be done about a source's problem, beyond reading it again. */
export function sourceFix(
	s: Pick<Source, 'problem' | 'new_key' | 'declared'>
): 'key' | 'accept' | null {
	if (s.declared) return null;
	if (s.problem?.code === 'key_changed' && s.new_key) return 'key';
	if (s.problem?.code === 'rolled_back') return 'accept';
	return null;
}

/** "42 plugins", "1 plugin", or nothing when the source has not been read. */
export const pluginCount = (n: number | null | undefined) =>
	n === null || n === undefined ? '' : `${n} ${n === 1 ? 'plugin' : 'plugins'}`;

/**
 * A source on the machine homeCore runs on, over plain http: only a homeCore
 * started for a trial takes one, and it says so itself when it doesn't. The
 * app can't tell which it is talking to, so it lets homeCore answer.
 */
const onThisMachine = (t: string) => /^http:\/\/127\.0\.0\.1(:\d+)?(\/\S*)?$/i.test(t.trim());

/** A typed address is worth looking up: it names a host. */
export function looksLikeAddress(typed: string): boolean {
	const t = typed.trim();
	if (!t || /\s/.test(t)) return false;
	if (onThisMachine(t)) return true;
	if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !/^https:\/\//i.test(t)) return false;
	return /^(https:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(t);
}

/** Why an address can't be a source's, for the field's own note. */
export function addressProblem(typed: string): string | null {
	const t = typed.trim();
	if (!t) return null;
	if (onThisMachine(t)) return null;
	if (/^http:\/\//i.test(t)) return 'A source’s address starts with https://';
	return looksLikeAddress(t) ? null : 'That is not a source’s address.';
}

// ---- a Catalog plugin, in words ----

type Listed = Pick<
	RegistryPlugin,
	| 'source'
	| 'reviewed'
	| 'author'
	| 'repo'
	| 'source_code'
	| 'license'
	| 'withdrawn'
	| 'withdrawn_versions'
	| 'versions'
	| 'asks'
	| 'name'
>;

/** Whether it is homeCore's own: from the registry, or a homeCore that names no source. */
export const isOfficial = (p: Pick<RegistryPlugin, 'source'>) =>
	!p.source || kindOf(p.source.kind) === 'official';

/** "by dana" under a card's name; "homeCore" for homeCore's own. */
export function byline(p: Pick<RegistryPlugin, 'source' | 'author'>): string {
	if (isOfficial(p)) return 'homeCore';
	return p.author ? `by ${p.author}` : `from ${p.source?.name ?? 'another source'}`;
}

/** The standing line on a plugin that is not homeCore's own. */
export function reviewLine(p: Pick<RegistryPlugin, 'source'>): string | null {
	if (isOfficial(p)) return null;
	return kindOf(p.source?.kind) === 'community'
		? 'Listed by its author, not reviewed, tested or vouched for by homeCore.'
		: `Listed by ${p.source?.name ?? 'another source'}, not reviewed, tested or vouched for by homeCore.`;
}

/** "Open source, MIT" or "Closed source". */
export function licenseLine(p: Pick<RegistryPlugin, 'source_code' | 'license'>): string {
	if (p.source_code !== 'open') return 'Closed source';
	return p.license ? `Open source, ${p.license}` : 'Open source';
}

/**
 * Where a version comes from: "Built from github.com/dana/hc-shelly at
 * v0.1.0". A closed-source one is only released there: nobody can read what
 * it was built from.
 */
export function originLine(
	p: Pick<RegistryPlugin, 'repo' | 'source'> & { source_code?: string },
	version?: string
): string {
	if (p.repo)
		return `${p.source_code === 'closed' ? 'Released at' : 'Built from'} github.com/${p.repo}${version ? ` ${p.source_code === 'closed' ? 'as' : 'at'} v${version.replace(/^v/, '')}` : ''}`;
	return `Listed by ${p.source?.name ?? 'its source'}`;
}

/** The link to its source, when the source names a repository. */
export const repoLink = (p: Pick<RegistryPlugin, 'repo' | 'source_code'>) =>
	p.repo && p.source_code === 'open' && /^[\w.-]+\/[\w.-]+$/.test(p.repo)
		? `https://github.com/${p.repo}`
		: null;

/** A contact as a link: an https address, or a mail address. */
export function contactLink(contact: string | undefined): string | null {
	if (!contact) return null;
	if (/^https:\/\//i.test(contact)) return contact;
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? `mailto:${contact}` : null;
}

/** What `version` of a source's plugin asks for; the newest's when none is named. */
export function asksOf(p: Pick<RegistryPlugin, 'versions' | 'asks'>, version?: string): Asks {
	const v = version ? p.versions.find((x) => x.version === version) : undefined;
	return v ? (v.asks ?? {}) : (p.asks ?? {});
}

const said = (a: Asks) => [...(a.listen ?? []).map((port) => `port ${port}`), ...(a.devices ?? [])];

export interface Can {
	title: string;
	detail: string;
	/** `safe` is a limit on it, `open` something it is free to do, `asks` something it asked for. */
	tone: 'safe' | 'open' | 'asks';
}

/**
 * What a plugin from another source can do, as the install screen lists it.
 * The network line is always there: homeCore cannot limit where it connects.
 */
export function canDo(asks: Asks, contained = true, on?: string, waitsFor?: string): Can[] {
	const ports = asks.listen ?? [];
	const devices = asks.devices ?? [];
	const out: Can[] = [
		waitsFor
			? {
					// Nothing keeps it to a folder there yet, so nothing says it is kept.
					title: `Not installed until ${waitsFor} is updated`,
					detail:
						'An updated runtime keeps it to its own folder: it cannot read the runtime’s key to homeCore or the other plugins there.',
					tone: 'asks'
				}
			: contained
				? {
						title: on ? `Kept to its own folder on ${on}` : 'Kept to its own folder',
						detail: on
							? 'That runtime runs it. It cannot read the runtime’s key to homeCore or the other plugins there.'
							: 'It cannot read homeCore’s settings, your passwords, or other plugins.',
						tone: 'safe'
					}
				: {
						title: on ? `Not kept to its own folder on ${on}` : 'Not kept to its own folder',
						detail: on
							? 'It can read everything that runtime can, its key to homeCore and the other plugins there included.'
							: 'It can read homeCore’s settings and passwords and every plugin’s files.',
						tone: 'open'
					},
		{
			title: 'Can reach your network and the internet',
			detail: 'Every plugin that talks to devices can. homeCore cannot limit where it connects.',
			tone: 'open'
		}
	];
	if (!ports.length && !devices.length)
		out.push({
			title: 'Asks for nothing else',
			detail: 'No USB devices, no ports of its own.',
			tone: 'safe'
		});
	if (ports.length)
		out.push({
			title: `Listens on ${ports.length === 1 ? 'port' : 'ports'} ${ports.join(', ')}`,
			detail: 'Other things on your network can connect to it there.',
			tone: 'asks'
		});
	if (devices.length)
		out.push({
			title: `Uses ${devices.join(', ')}`,
			detail: `${devices.length === 1 ? 'A device' : 'Devices'} plugged into ${on ? 'the computer that runtime is on' : 'this computer'}, such as a USB stick.`,
			tone: 'asks'
		});
	return out;
}

/**
 * What `to` asks for beyond what is in force: an update that asks for more
 * says so. `held` is what the installed plugin was given when it was
 * installed (its record's `asks`, core 0.3.26) and is what counts: the
 * version it runs may no longer be in the source's list. Without it, what
 * the list says the version `from` asks for; with neither, nothing is known
 * and nothing is said.
 */
export function asksMore(
	p: Pick<RegistryPlugin, 'versions' | 'asks'>,
	from: string | undefined,
	to: string,
	held?: Asks | null
): string[] {
	const listed = !!from && p.versions.some((v) => v.version === from);
	if (!held && !listed) return [];
	const had = new Set(said(held ?? asksOf(p, from)));
	return said(asksOf(p, to)).filter((x) => !had.has(x));
}

/**
 * When a source was last read, and when a list from it was last accepted if
 * that reads as another time: a source whose key changed or whose list was
 * refused is still read, and keeps the list it had.
 */
export function lastReadLine(
	s: Pick<Source, 'checked_at' | 'accepted_at'>,
	now: number
): string | null {
	if (!s.checked_at) return null;
	const read = agoOf(s.checked_at, now);
	const taken = s.accepted_at ? agoOf(s.accepted_at, now) : null;
	if (!taken) return `${read}. No list from it has been accepted`;
	return taken === read ? read : `${read}. The list in use was read ${taken}`;
}

/** Why a plugin or one version of it was withdrawn; null when it was not. */
export function withdrawnOf(
	p: Pick<RegistryPlugin, 'withdrawn' | 'withdrawn_versions'>,
	version?: string
): { whole: boolean; reason: string; date: string } | null {
	const w = p.withdrawn ?? (version ? p.withdrawn_versions?.[version] : undefined);
	if (!w) return null;
	return { whole: !!p.withdrawn, reason: w.reason?.trim() ?? '', date: w.date?.trim() ?? '' };
}

/** homeCore's remedies come without their last period; shown, they end like a sentence. */
export const ended = (text: string | null | undefined): string => {
	const t = (text ?? '').trim();
	return !t || /[.!?…]$/.test(t) ? t : `${t}.`;
};

/** "Withdrawn by its source on 2027-01-03: It bricks dimmers." */
export function withdrawnLine(
	p: Pick<RegistryPlugin, 'withdrawn' | 'withdrawn_versions' | 'source'>,
	version?: string
): string | null {
	const w = withdrawnOf(p, version);
	if (!w) return null;
	const what = w.whole ? 'Withdrawn' : `Version ${version} was withdrawn`;
	const by = ` by ${p.source?.name ?? 'its source'}`;
	const on = w.date ? ` on ${w.date}` : '';
	return `${what}${by}${on}${w.reason ? `: ${w.reason}` : '.'}`;
}

/** The risk a homeCore refused an install without (409 `risk_not_accepted`). */
export function riskOf(r: { ok: boolean; status?: number; body?: unknown }): {
	statement: string;
	asks: Asks;
} | null {
	if (r.ok || r.status !== 409) return null;
	const body = r.body as { code?: unknown; risk?: { statement?: unknown; asks?: Asks } } | null;
	if (body?.code !== 'risk_not_accepted' || typeof body.risk?.statement !== 'string') return null;
	return { statement: body.risk.statement, asks: body.risk.asks ?? {} };
}

// ---- the Catalog's source filter ----

export const ALL_SOURCES = '';

/** The chips above the Catalog: every source that lists something, with how many. */
export function sourceChips(
	plugins: Pick<RegistryPlugin, 'source'>[],
	sources: Pick<CatalogSource, 'id' | 'name' | 'kind'>[]
): { id: string; label: string; count: number }[] {
	const idOf = (p: Pick<RegistryPlugin, 'source'>) => p.source?.id ?? 'homecore';
	const names = new Map(sources.map((s) => [s.id, s.name]));
	const counts = new Map<string, number>();
	for (const p of plugins) counts.set(idOf(p), (counts.get(idOf(p)) ?? 0) + 1);
	// One source needs no filter.
	if (counts.size < 2) return [];
	const order = [...new Set([...sources.map((s) => s.id), ...counts.keys()])];
	return [
		{ id: ALL_SOURCES, label: 'All sources', count: plugins.length },
		...order
			.filter((id) => counts.has(id))
			.map((id) => ({
				id,
				label: names.get(id) ?? plugins.find((p) => idOf(p) === id)?.source?.name ?? 'homeCore',
				count: counts.get(id) ?? 0
			}))
	];
}

/** The plugins of one source; all of them for `ALL_SOURCES`. */
export const fromSource = <P extends Pick<RegistryPlugin, 'source'>>(
	plugins: P[],
	source: string
) =>
	source === ALL_SOURCES ? plugins : plugins.filter((p) => (p.source?.id ?? 'homecore') === source);

/** The sources the Catalog could not read, to say so above the list. */
export const troubled = (sources: CatalogSource[]) =>
	sources.filter((s) => s.enabled && (s.status === 'problem' || s.status === 'stale') && s.problem);

/** The newest version of a source's plugin that is on offer here. */
export function newestOffered(p: Pick<RegistryPlugin, 'versions'>): string | undefined {
	return p.versions.map((v) => v.version).sort((a, b) => compareVersions(b, a))[0];
}

// ---- an installed plugin ----

type Running = Pick<
	PluginRecord,
	'contained' | 'containment' | 'notices' | 'source' | 'status' | 'runtime'
> &
	Pick<PluginRecord, 'uncontained_by' | 'uncontained_at'>;

/** "Alex turned containment off on Dec 30." for a plugin let out of its folder; empty when nobody is named. */
export function letOutBy(
	p: Pick<PluginRecord, 'uncontained_by' | 'uncontained_at'>,
	locale?: string
): string {
	const who = (p.uncontained_by ?? '').replace(/^user:/, '');
	if (!who) return '';
	const day = shortDay(p.uncontained_at, locale);
	// homeCore names a request from a trusted address `ip_whitelist`.
	const trusted = who === 'whitelist' || who === 'ip_whitelist';
	return `${trusted ? 'Someone at a trusted address' : who} turned containment off${day ? ` on ${day}` : ''}.`;
}

/** homeCore's notice that this computer cannot contain plugins. */
const cannotContain = (p: Pick<PluginRecord, 'notices'>) =>
	(p.notices ?? []).find((n) => n.code === 'cannot_contain');

export interface Containment {
	state: 'contained' | 'pending' | 'open' | 'cannot';
	word: string;
	tone: 'good' | 'off' | 'bad' | 'on';
	line: string;
	/** What the switch offers. */
	action: string;
}

/**
 * Whether a plugin is kept to its own folder, as its page says it. Contained
 * is quiet. Not contained is a standing mark. A plugin that cannot be
 * contained on this computer is not started until an admin chooses.
 */
export function containmentOf(p: Running): Containment {
	return p.runtime ? onRuntime(p, p.runtime.name || 'its runtime') : onCore(p);
}

/** The same for a plugin a runtime runs: the runtime contains it, and says so. */
function onRuntime(p: Running, on: string): Containment {
	const cannot = cannotContain(p);
	if (p.contained && cannot)
		return {
			state: 'cannot',
			word: 'Not started',
			tone: 'bad',
			line: cannot.message,
			action: 'Run without containment'
		};
	if (!p.contained)
		return {
			state: 'open',
			word: 'Not contained',
			tone: 'on',
			line: `It can read everything ${on} can, its key to homeCore and the other plugins there included.${letOutBy(p) ? ` ${letOutBy(p)}` : ''}`,
			action: 'Contain it'
		};
	if (!p.containment)
		return {
			state: 'pending',
			word: 'Contained when it starts',
			tone: 'off',
			line: `${on} keeps it to its own folder from its next start, and has not said yet that it does.`,
			action: 'Run without containment'
		};
	const partial = p.containment.files && !p.containment.listening;
	return {
		state: 'contained',
		word: 'Contained',
		tone: 'good',
		line: partial
			? `Kept to its own folder on ${on}. That computer’s system is too old to limit the ports it opens.`
			: `Kept to its own folder on ${on}. It cannot read the runtime’s key to homeCore or the other plugins there.`,
		action: 'Run without containment'
	};
}

function onCore(p: Running): Containment {
	const cannot = cannotContain(p);
	if (p.contained && cannot)
		return {
			state: 'cannot',
			word: 'Not started',
			tone: 'bad',
			line: cannot.message,
			action: 'Run without containment'
		};
	if (!p.contained)
		return {
			state: 'open',
			word: 'Not contained',
			tone: 'on',
			line: `It can read homeCore’s settings and passwords and other plugins’ files.${letOutBy(p) ? ` ${letOutBy(p)}` : ''}`,
			action: 'Contain it'
		};
	if (!p.containment)
		return {
			state: 'pending',
			word: 'Contained when it starts',
			tone: 'off',
			line: 'It is kept to its own folder from its next start.',
			action: 'Run without containment'
		};
	const partial = p.containment.files && !p.containment.listening;
	return {
		state: 'contained',
		word: 'Contained',
		tone: 'good',
		line: partial
			? 'Kept to its own folder. This computer’s system is too old to limit the ports it opens.'
			: 'Kept to its own folder. It cannot read homeCore’s settings, your passwords, or other plugins.',
		action: 'Run without containment'
	};
}

/** Whether the Plugins list marks it: only what a person should notice. */
export function containmentMark(p: Running): { word: string; tone: 'bad' | 'on' } | null {
	const c = containmentOf(p);
	// homeCore's own plugins are not contained, and that is not news.
	if (c.state === 'open' && !p.source) return null;
	return c.state === 'open' || c.state === 'cannot'
		? { word: c.word, tone: c.tone as 'bad' | 'on' }
		: null;
}

/**
 * Where a source's plugin will run, for the install screen: on homeCore, or
 * on the runtime named (the one chosen, or the only one that can run it).
 */
export function runsLine(
	need: { state: string; kind?: string; on?: { runtime_id: string; name: string }[] },
	chosen: string | undefined,
	kind: (k: string) => string,
	/** Whether a runtime is too old to be given this plugin: it keeps nothing to a folder. */
	old: (r: { runtime_id: string; name: string }) => boolean = () => false
): { on?: string; line: string; waitsFor?: string } {
	if (need.state === 'here')
		return { line: 'It runs on homeCore’s own computer, kept to its own folder.' };
	const word = kind(need.kind ?? '');
	if (need.state !== 'ready' || !need.on?.length)
		return { line: `It runs on a ${word} runtime, kept to its own folder there.` };
	const rt =
		need.on.find((r) => r.runtime_id === chosen) ?? (need.on.length === 1 ? need.on[0] : undefined);
	if (rt ? old(rt) : need.on.every(old)) {
		// No promise of containment from a runtime that cannot keep it.
		const which = rt ? rt.name : `one of your ${word} runtimes`;
		return {
			waitsFor: which,
			line: rt
				? `It would run on ${rt.name}, a ${word} runtime, which is too old to keep a plugin to its own folder. Nothing is installed until ${rt.name} is updated.`
				: `It would run on one of your ${word} runtimes, and each is too old to keep a plugin to its own folder. Nothing is installed until one is updated.`
		};
	}
	if (!rt)
		return {
			line: `It runs on one of your ${word} runtimes, which you choose, kept to its own folder there.`
		};
	return {
		on: rt.name,
		line: `It runs on ${rt.name}, a ${word} runtime, kept to its own folder there. homeCore downloads it, checks it against the source’s signed list and hands it over; the runtime installs nothing else.`
	};
}

/**
 * The oldest runtime host homeCore gives a source's plugin to (core 0.3.26):
 * the first that keeps one to its own folder and installs nothing homeCore
 * did not check.
 */
export const SOURCE_MIN_HOST = '0.2.13';

/** Whether a runtime is too old for a source's plugin. One that never said its version is. */
export const tooOldForSources = (r: { host_version?: string | null }) =>
	!r.host_version || compareVersions(r.host_version, SOURCE_MIN_HOST) < 0;

/** What to tell the person about such a runtime, before they try. */
export const tooOldLine = (r: { name: string; host_version?: string | null }) =>
	`${r.name} ${r.host_version ? `is version ${r.host_version}` : 'has not said which version it is'}. Plugins from a source need version ${SOURCE_MIN_HOST} or later, which keeps them to their own folder. Update it first: pull the newer image and restart its container.`;

/** The source's notices on an installed plugin: withdrawn, or its source is gone. */
export const sourceNotices = (p: Pick<PluginRecord, 'notices'>): Notice[] =>
	(p.notices ?? []).filter((n) => n.code === 'withdrawn' || n.code === 'source_gone');

/** Whether its source withdrew it or the version it runs. */
export const isWithdrawn = (p: Pick<PluginRecord, 'notices'>) =>
	(p.notices ?? []).some((n) => n.code === 'withdrawn');

/** Where an installed plugin came from, for its page and its row. */
export function installedFrom(
	p: Pick<PluginRecord, 'source'>,
	/** The sources homeCore has, or null while they have not been read yet. */
	sources: Pick<CatalogSource, 'id' | 'name' | 'kind' | 'enabled'>[] | null
): { word: string; kind: SourceKind; tone: 'info' | 'media' | 'off'; gone: boolean } | null {
	// Not read yet is not "removed": nothing is said until the sources are known.
	if (!p.source || !sources) return null;
	const s = sources.find((x) => x.id === p.source);
	if (!s) return { word: 'Source removed', kind: 'other', tone: 'off', gone: true };
	const badge = sourceBadge(s);
	return {
		word: badge.word,
		kind: badge.kind,
		tone: !s.enabled ? 'off' : badge.tone === 'good' ? 'off' : badge.tone,
		gone: !s.enabled
	};
}

/** The entry a source plugin's update comes from, to send with the install. */
export const updateFrom = (reg: Listed | null | undefined) =>
	reg && !isOfficial(reg) && reg.source ? { source: reg.source.id, acceptRisk: true } : undefined;
